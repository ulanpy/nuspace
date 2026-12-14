import asyncio
import json
from contextlib import suppress
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from redis.exceptions import RedisError

from backend.modules.auth.dependencies import get_creds_or_401, get_creds_or_guest, is_guest
from backend.modules.search.dependencies import (
    get_overview_seed_store,
    get_overview_service,
    get_search_service,
)
from backend.modules.search.overview import OverviewResponse, OverviewService
from backend.modules.search.overview_agent.limits import OverviewLimiter
from backend.modules.search.overview_seed import OverviewSeedStore
from backend.modules.search.retrieval import SearchUnavailable
from backend.modules.search.schemas import SearchKind, SearchResponse
from backend.modules.search.search_agent import ProgressCallback
from backend.modules.search.service import SearchService

router = APIRouter(prefix="/search", tags=["Search"])


@router.get("/results", response_model=SearchResponse)
async def search_results(
    http_response: Response,
    viewer: Annotated[tuple[dict, dict], Depends(get_creds_or_guest)],
    service: Annotated[SearchService, Depends(get_search_service)],
    seeds: Annotated[OverviewSeedStore, Depends(get_overview_seed_store)],
    q: Annotated[str, Query(max_length=256, description="What to search for.")],
    kind: Annotated[SearchKind | None, Query(description="Only this kind of Source.")] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> SearchResponse:
    """Ranked Sources from every structured source that this viewer may open.

    Anyone may search; what comes back follows the viewer (ADR 0011). The pager
    is stateless: ask again with a larger `offset`, and dedupe by `id`. Past
    Meilisearch's `maxTotalHits` (1,000) the results are empty.
    """
    try:
        response = await service.search(viewer, query=q, kind=kind, offset=offset, limit=limit)
    except SearchUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Search is unavailable"
        ) from exc
    if offset == 0 and response.query and not is_guest(viewer):
        response.overview_seed = await seeds.store(viewer[0]["sub"], response)
    http_response.headers["Cache-Control"] = "private, no-store"
    return response


@router.get("/overview", response_model=OverviewResponse)
async def search_overview(
    request: Request,
    http_response: Response,
    viewer: Annotated[tuple[dict, dict], Depends(get_creds_or_401)],
    service: Annotated[OverviewService, Depends(get_overview_service)],
    seeds: Annotated[OverviewSeedStore, Depends(get_overview_seed_store)],
    q: Annotated[str, Query(max_length=256, description="What to search for.")],
    kind: SearchKind | None = None,
    seed: Annotated[str | None, Query(pattern="^[0-9a-f]{32}$")] = None,
) -> OverviewResponse | StreamingResponse:
    """A short cited answer over the top Sources this viewer may open (signed in only).

    The server can reuse the first page of results as evidence. The model may
    answer immediately or search again. `answer` is null on insufficient
    evidence, abstention, or failure.
    """

    async def answer(on_progress: ProgressCallback | None = None) -> OverviewResponse:
        try:
            initial = (
                await seeds.read(seed, viewer_sub=viewer[0]["sub"], query=q.strip(), kind=kind)
                if seed
                else None
            )
            if initial is not None:
                initial = await service.search.recheck_overview_sources(viewer, initial)
            return await service.overview(
                viewer, query=q, kind=kind, initial=initial, on_progress=on_progress
            )
        except SearchUnavailable:
            return OverviewResponse(answer=None)

    limiter = OverviewLimiter(request.app.state.redis)
    try:
        lease, retry = await limiter.acquire(viewer[0]["sub"])
    except (TimeoutError, RedisError):
        raise HTTPException(status_code=503, detail="AI Overview is temporarily unavailable")
    if lease is None:
        raise HTTPException(
            status_code=429, detail="AI Overview limit reached", headers={"Retry-After": str(retry)}
        )

    if "text/event-stream" not in request.headers.get("accept", ""):
        try:
            http_response.headers["Cache-Control"] = "private, no-store"
            return await answer()
        finally:
            await limiter.release(lease)

    async def stream():
        titles: asyncio.Queue[str | None] = asyncio.Queue()

        async def generate() -> OverviewResponse:
            try:
                return await answer(titles.put_nowait)
            finally:
                titles.put_nowait(None)

        task = asyncio.create_task(generate())
        try:
            yield ": connected\n\n"
            while (title := await titles.get()) is not None:
                yield f"event: progress\ndata: {json.dumps({'title': title})}\n\n"
            result = await task
            yield f"event: result\ndata: {result.model_dump_json()}\n\n"
        finally:
            if not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
            await limiter.release(lease)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
