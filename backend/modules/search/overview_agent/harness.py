"""Run one viewer's Overview through Google ADK."""

import asyncio
from collections.abc import AsyncGenerator
from uuid import uuid4

from google.adk.agents import LlmAgent, RunConfig
from google.adk.models import BaseLlm, LlmRequest, LlmResponse
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.adk.telemetry.context import ContentCapturingMode, TelemetryConfig
from google.genai import types

from backend.modules.search.overview_agent.tools import OverviewTools
from backend.modules.search.search_agent import (
    AGENT_TIMEOUT_SECONDS,
    MAX_ROUNDS,
    MAX_TOOL_CALLS_PER_ROUND,
    ModelReply,
    OverviewRun,
)


class _TurnModelAdapter(BaseLlm):
    """Adapt deterministic test doubles to ADK's model boundary."""

    model: str = "overview-test"
    delegate: object
    calls: int = 0

    async def generate_content_async(
        self, llm_request: LlmRequest, stream: bool = False
    ) -> AsyncGenerator[LlmResponse, None]:
        allow_search = self.calls < MAX_ROUNDS
        self.calls += 1
        reply = await self.delegate.turn(llm_request.contents, allow_search=allow_search)
        content = reply.content or types.Content(
            role="model", parts=[types.Part.from_text(text=reply.text)]
        )
        yield LlmResponse(
            content=content,
            usage_metadata=types.GenerateContentResponseUsageMetadata(
                prompt_token_count=reply.input_tokens, candidates_token_count=reply.output_tokens
            ),
        )


class OverviewSearchAgent:
    def __init__(self, search, model, *, grades=None, content=None) -> None:
        self.search, self.model, self.grades, self.content = search, model, grades, content

    async def run(
        self, viewer, *, query, prompt, sources, on_progress=None, stats=None
    ) -> OverviewRun:
        from backend.modules.search.overview import (
            _RESPONSE_SCHEMA,
            OUTPUT_TOKEN_CAP,
            SYSTEM_PROMPT,
        )
        from backend.modules.search.search_agent import RunStats

        stats = stats if stats is not None else RunStats()
        tools = OverviewTools(
            viewer, query, sources, self.search, self.grades, self.content, on_progress, stats
        )
        model = (
            self.model.create_llm()
            if hasattr(self.model, "create_llm")
            else _TurnModelAdapter(delegate=self.model)
        )
        stats.model = model.model
        rounds = 0

        def before_model(callback_context, llm_request):
            nonlocal rounds
            rounds += 1
            stats.model_calls += 1
            tools.calls_this_round = 0
            if rounds > MAX_ROUNDS:
                llm_request.config.tools = []
                llm_request.tools_dict.clear()
                llm_request.config.response_mime_type = "application/json"
                llm_request.config.response_schema = types.Schema.model_validate(_RESPONSE_SCHEMA)

        agent = LlmAgent(
            name="nuspace_overview",
            model=model,
            instruction=SYSTEM_PROMPT
            + f"\nUse at most {MAX_TOOL_CALLS_PER_ROUND} tool calls per round.",
            tools=tools.declarations(),
            generate_content_config=types.GenerateContentConfig(
                temperature=0.2,
                max_output_tokens=OUTPUT_TOKEN_CAP,
                thinking_config=(
                    types.ThinkingConfig(thinking_level="MINIMAL")
                    if model.model.startswith("gemini-3-flash")
                    else None
                ),
            ),
            before_model_callback=before_model,
        )
        sessions = InMemorySessionService()
        session_id = str(uuid4())
        user_id = str(uuid4())
        await sessions.create_session(
            app_name="nuspace_overview", user_id=user_id, session_id=session_id
        )
        runner = Runner(app_name="nuspace_overview", agent=agent, session_service=sessions)
        usage_events = 0
        text = ""
        try:
            async with asyncio.timeout(AGENT_TIMEOUT_SECONDS):
                async for event in runner.run_async(
                    user_id=user_id,
                    session_id=session_id,
                    new_message=types.Content(
                        role="user", parts=[types.Part.from_text(text=prompt)]
                    ),
                    run_config=RunConfig(
                        max_llm_calls=MAX_ROUNDS + 1,
                        telemetry=TelemetryConfig(
                            capture_message_content=ContentCapturingMode.NO_CONTENT
                        ),
                    ),
                ):
                    if event.usage_metadata:
                        usage_events += 1
                        stats.input_tokens += event.usage_metadata.prompt_token_count or 0
                        stats.output_tokens += event.usage_metadata.candidates_token_count or 0
                        stats.thinking_tokens += event.usage_metadata.thoughts_token_count or 0
                    if event.finish_reason:
                        stats.finish_reason = str(event.finish_reason)
                    if event.is_final_response() and event.content:
                        text = "".join(
                            p.text for p in (event.content.parts or []) if p.text and not p.thought
                        ).strip()
        finally:
            await runner.close()
            if hasattr(self.model, "close_llm"):
                await self.model.close_llm(model)
        stats.usage_complete = usage_events == stats.model_calls and usage_events > 0
        return OverviewRun(
            ModelReply(
                text=text, input_tokens=stats.input_tokens, output_tokens=stats.output_tokens
            ),
            tools.evidence.sources,
        )
