from fastapi import Depends, Request

from backend.common.dependencies import get_infra, get_uow
from backend.common.schemas import Infra
from backend.core.database.uow import UnitOfWork
from backend.modules.events.dependencies import get_event_service
from backend.modules.events.service import EventService
from backend.modules.pages.dependencies import get_page_service
from backend.modules.pages.service import PageService
from backend.modules.search.content_tools import OverviewContentTools
from backend.modules.search.overview import GeminiOverviewModel, OverviewService
from backend.modules.search.overview_seed import OverviewSeedStore
from backend.modules.search.retrieval import LexicalRetriever
from backend.modules.search.search_agent import OverviewModel
from backend.modules.search.service import SearchService


async def get_search_service(
    request: Request,
    uow: UnitOfWork = Depends(get_uow),
) -> SearchService:
    return SearchService(
        uow=uow,
        retriever=LexicalRetriever(request.app.state.meilisearch_client),
        service_origin=request.app.state.config.service_origin,
        embeddings=getattr(request.app.state, "embeddings", None),
        channel_search_enabled=request.app.state.config.TELEGRAM_CHANNEL_SEARCH_ENABLED,
    )


def get_overview_model() -> OverviewModel:
    return GeminiOverviewModel()


def get_overview_seed_store(request: Request) -> OverviewSeedStore:
    return OverviewSeedStore(request.app.state.redis)


async def get_overview_service(
    search: SearchService = Depends(get_search_service),
    model: OverviewModel = Depends(get_overview_model),
    uow: UnitOfWork = Depends(get_uow),
    events: EventService = Depends(get_event_service),
    pages: PageService = Depends(get_page_service),
    infra: Infra = Depends(get_infra),
) -> OverviewService:
    content = OverviewContentTools(events, pages, infra, search.service_origin)
    return OverviewService(search, model, uow=uow, content=content)
