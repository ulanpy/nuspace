from fastapi import Depends, Request

from backend.common.dependencies import get_uow
from backend.core.database.uow import UnitOfWork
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
) -> OverviewService:
    return OverviewService(search, model, uow=uow)
