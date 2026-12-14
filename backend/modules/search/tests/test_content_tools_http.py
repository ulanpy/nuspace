import json
from datetime import datetime, timezone

import pytest
from backend.modules.events.models import (
    Event,
    EventStatus,
    EventTag,
    EventType,
    RegistrationPolicy,
)
from backend.modules.pages.models import Page, PageVisibility
from backend.modules.pages.search_indexes import PAGES_INDEX
from backend.modules.search.content_tools import EVENTS_TOOL_NAME, PAGES_TOOL_NAME
from backend.modules.search.dependencies import get_overview_model
from backend.modules.search.search_agent import ModelReply
from google.genai import types


def _tool_calls(*calls) -> ModelReply:
    return ModelReply(
        content=types.Content(
            role="model",
            parts=[
                types.Part(function_call=types.FunctionCall(name=name, args=args))
                for name, args in calls
            ],
        )
    )


@pytest.mark.parametrize("stream", [False, True])
@pytest.mark.asyncio
async def test_content_tools_filter_lists_read_details_and_enforce_viewer_access(
    app,
    db,
    member,
    owner,
    monkeypatch,
    search_settled,
    stream,
) -> None:
    monkeypatch.setattr(app.state, "embeddings", None)

    async with db.begin() as session:
        events = [
            Event(
                creator_sub=owner.sub,
                name=name,
                description="Campus programme",
                place="Atrium",
                policy=RegistrationPolicy.open,
                type=EventType.social,
                status=status,
                tag=EventTag.regular,
                start_datetime=datetime(2030, 3, day, 10, tzinfo=timezone.utc),
                end_datetime=datetime(2030, 3, day, 12, tzinfo=timezone.utc),
            )
            for name, day, status in (
                ("Career Fair", 5, EventStatus.approved),
                ("Pending Fair", 5, EventStatus.pending),
                ("Later Fair", 10, EventStatus.approved),
            )
        ]
        pages = [
            Page(
                name="Robotics Club",
                slug="robotics-club",
                owner=owner.sub,
                description="Student club",
                content_text="Meetings take place on Thursdays.",
            ),
            Page(
                name="Robotics Draft",
                slug="robotics-draft",
                owner=owner.sub,
                visibility=PageVisibility.private,
                content_text="Private meeting notes.",
            ),
        ]
        session.add_all([*events, *pages])
    await PAGES_INDEX.upsert_many(app.state.meilisearch_client, pages)
    await search_settled()

    class Model:
        async def turn(self, history, *, allow_search):
            if len(history) == 1:
                assert "Asia/Almaty" in history[0].parts[0].text
                return _tool_calls(
                    (
                        EVENTS_TOOL_NAME,
                        {
                            "ids": [events[0].id, events[1].id],
                            "progress_title": "Checking the fair location",
                        },
                    ),
                    (PAGES_TOOL_NAME, {"slugs": ["robotics-club", "robotics-draft"]}),
                )
            event_results, page_results = [
                part.function_response.response for part in history[2].parts
            ]
            (event,) = event_results["items"]
            (page,) = page_results["items"]
            assert event["title"] == "Career Fair" and event["place"] == "Atrium"
            assert event["starts_at"] == "2030-03-05T15:00:00+05:00"
            assert page["content"] == "Meetings take place on Thursdays."
            assert len(page["owner"]) > 0
            if len(history) == 3:
                return _tool_calls(
                    (
                        EVENTS_TOOL_NAME,
                        {
                            "from_datetime": "2030-03-05T00:00:00+05:00",
                            "to_datetime": "2030-03-06T00:00:00+05:00",
                        },
                    ),
                    (PAGES_TOOL_NAME, {"keyword": "Robotics"}),
                )
            event_results, page_results = [
                part.function_response.response for part in history[4].parts
            ]
            assert [item["id"] for item in event_results["items"]] == [events[0].id]
            assert [item["slug"] for item in page_results["items"]] == ["robotics-club"]
            sources = [event["source"], page["source"]]
            return ModelReply(
                json.dumps(
                    {
                        "type": "answer",
                        "answer": "The fair is in the Atrium. "
                        + "".join(f"[{n}]" for n in sources),
                        "sources": sources,
                    }
                )
            )

    monkeypatch.setitem(app.dependency_overrides, get_overview_model, Model)
    response = await member.client.get(
        "/api/search/overview",
        params={"q": "Find campus details"},
        headers={"Accept": "text/event-stream"} if stream else {},
    )
    assert response.status_code == 200, response.text
    if stream:
        assert response.headers["content-type"].startswith("text/event-stream")
        assert response.headers["x-accel-buffering"] == "no"
        connected, progress, final = response.text.strip().split("\n\n")
        assert connected == ": connected"
        assert progress.startswith("event: progress\n")
        assert json.loads(progress.partition("data: ")[2]) == {
            "title": "Checking the fair location"
        }
        assert final.startswith("event: result\n")
        result = json.loads(final.partition("data: ")[2])
    else:
        result = response.json()
    assert result["answer"].startswith("The fair is in the Atrium.")
    assert [source["id"] for source in result["sources"]] == [
        f"event:{events[0].id}",
        f"page:{pages[0].id}",
    ]


@pytest.mark.asyncio
async def test_page_tool_can_continue_after_a_long_page_excerpt(app, db, member, monkeypatch):
    monkeypatch.setattr(app.state, "embeddings", None)
    async with db.begin() as session:
        session.add(Page(name="Long Page", slug="long-page", content_text="x" * 2400 + "End"))

    class Model:
        async def turn(self, history, *, allow_search):
            if len(history) == 1:
                return _tool_calls((PAGES_TOOL_NAME, {"slugs": ["long-page"]}))
            (page,) = history[-1].parts[0].function_response.response["items"]
            if len(history) == 3:
                assert page["next_text_offset"] == len(page["content"]) == 2400
                return _tool_calls(
                    (
                        PAGES_TOOL_NAME,
                        {
                            "slugs": ["long-page"],
                            "text_offset": page["next_text_offset"],
                        },
                    )
                )
            assert page["content"] == "End" and page["next_text_offset"] is None
            return ModelReply(
                json.dumps(
                    {
                        "type": "answer",
                        "answer": f"End [{page['source']}]",
                        "sources": [page["source"]],
                    }
                )
            )

    monkeypatch.setitem(app.dependency_overrides, get_overview_model, Model)
    response = await member.client.get("/api/search/overview", params={"q": "How does it end?"})
    assert response.status_code == 200, response.text
    assert response.json()["answer"].startswith("End [")
