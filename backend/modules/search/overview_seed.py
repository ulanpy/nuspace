"""Short-lived, viewer-bound evidence from the first page of search results."""

import asyncio
from uuid import uuid4

from pydantic import BaseModel, ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError

from backend.modules.search.schemas import SearchKind, SearchResponse, SearchResult

_TTL_SECONDS = 120
_REDIS_TIMEOUT_SECONDS = 0.15


class _Evidence(BaseModel):
    result: SearchResult
    course_section: tuple[str, str] | None = None
    exact_course: bool = False


class _Seed(BaseModel):
    viewer_sub: str
    query: str
    kind: SearchKind | None
    evidence: list[_Evidence]


class OverviewSeedStore:
    def __init__(self, redis: Redis) -> None:
        self.redis = redis

    async def store(self, viewer_sub: str, response: SearchResponse) -> str | None:
        token = uuid4().hex
        seed = _Seed(
            viewer_sub=viewer_sub,
            query=response.query,
            kind=response.kind,
            evidence=[
                _Evidence(
                    result=result,
                    course_section=result._course_section,
                    exact_course=result._exact_course,
                )
                for result in response.results[:10]
            ],
        )
        try:
            async with asyncio.timeout(_REDIS_TIMEOUT_SECONDS):
                await self.redis.set(
                    f"search:overview-seed:{token}", seed.model_dump_json(), ex=_TTL_SECONDS
                )
        except (TimeoutError, RedisError):
            return None
        return token

    async def read(
        self, token: str, *, viewer_sub: str, query: str, kind: SearchKind | None
    ) -> list[SearchResult] | None:
        try:
            async with asyncio.timeout(_REDIS_TIMEOUT_SECONDS):
                raw = await self.redis.get(f"search:overview-seed:{token}")
            seed = _Seed.model_validate_json(raw) if raw else None
        except (TimeoutError, RedisError, ValidationError):
            return None
        if not seed or (seed.viewer_sub, seed.query, seed.kind) != (viewer_sub, query, kind):
            return None
        results = []
        for item in seed.evidence:
            item.result._course_section = item.course_section
            item.result._exact_course = item.exact_course
            results.append(item.result)
        return results
