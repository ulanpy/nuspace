from fastapi import Depends, Request

from backend.common.dependencies import get_uow
from backend.core.database.uow import UnitOfWork
from backend.modules.search.overview import GeminiOverviewModel, OverviewModel, OverviewService
from backend.modules.search.retrieval import LexicalRetriever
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
        course_info_enabled=request.app.state.config.COURSE_INFO_SEARCH_ENABLED,
    )


def get_overview_model() -> OverviewModel:
    return GeminiOverviewModel()


async def get_overview_service(
    search: SearchService = Depends(get_search_service),
    model: OverviewModel = Depends(get_overview_model),
) -> OverviewService:
    return OverviewService(search, model)
