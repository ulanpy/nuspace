"""Fill missing search embeddings from PostgreSQL without rebuilding Meilisearch.

python -m backend.bootstrap.backfill_search_embeddings
"""

import argparse
import asyncio

from backend.bootstrap.search_indexes import ALL_MEILISEARCH_INDEXES
from backend.common.utils.meilisearch import document_batches
from backend.core.configs.config import config
from backend.core.database.manager import AsyncDatabaseManager
from backend.modules.search.embeddings import EmbeddingIndex, GeminiEmbedder, document_text
from backend.modules.search.sources import EMBEDDED_SOURCES_BY_UID


async def backfill(
    db_manager: AsyncDatabaseManager, vectors: EmbeddingIndex, *, batch_size: int
) -> dict[str, int]:
    counts = {}
    for index in ALL_MEILISEARCH_INDEXES:
        source = EMBEDDED_SOURCES_BY_UID.get(index.uid)
        if source is None:
            continue
        primary_key = index.get_primary_key_name()
        searchable = index.get_searchable_names()
        print(f"Checking {source.name}…", flush=True)
        written = 0
        async for documents in document_batches(
            db_manager,
            index.model,
            index.get_document_names(),
            primary_key,
            index.to_document,
            batch_size,
        ):
            items = {
                str(document[primary_key]): document_text(document, searchable)
                for document in documents
            }
            written += await vectors.upsert(source.name, items, missing_only=True)
        counts[source.name] = written
        print(f"{source.name}: {written} new embeddings", flush=True)
    return counts


async def run(*, batch_size: int) -> None:
    db_manager = AsyncDatabaseManager()
    try:
        vectors = EmbeddingIndex(GeminiEmbedder(), db_manager.async_session_maker)
        await backfill(db_manager, vectors, batch_size=batch_size)
    finally:
        await db_manager.async_engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--batch-size", type=int, default=50)
    args = parser.parse_args()
    if args.batch_size < 1:
        parser.error("--batch-size must be positive")
    if not (config.gemini_use_enterprise or config.GEMINI_API_KEY):
        parser.error("Gemini needs to be configured for embedding backfill")
    asyncio.run(run(batch_size=args.batch_size))


if __name__ == "__main__":
    main()
