import os
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from openai import OpenAI
from dotenv import load_dotenv
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db import PROJECT_ROOT, get_engine


DEFAULT_EMBEDDING_MODEL = "text-embedding-3-small"
MAX_TOP_K = 3


class RetrievalError(RuntimeError):
    pass


@dataclass(frozen=True)
class RetrievedChunk:
    document_id: str
    document_type: str
    title: str
    content: str
    relationship: str


class DocumentRetriever:
    def __init__(self, engine: Engine, client: OpenAI, model: str) -> None:
        self.engine = engine
        self.client = client
        self.model = model

    def retrieve(
        self,
        *,
        work_order_id: str | None,
        asset_id: str | None,
        query: str,
        top_k: int = MAX_TOP_K,
    ) -> list[RetrievedChunk]:
        limit = min(max(top_k, 1), MAX_TOP_K)
        try:
            response = self.client.embeddings.create(model=self.model, input=query)
            embedding = response.data[0].embedding
            vector = "[" + ",".join(str(value) for value in embedding) + "]"
            statement = text(
                """
                SELECT document_id, document_type,
                    metadata ->> 'title' AS title, content,
                    CASE
                        WHEN work_order_id = :work_order_id THEN 'work_order'
                        WHEN asset_id = :asset_id THEN 'asset'
                        ELSE 'guidance'
                    END AS relationship
                FROM rag.document_chunks
                WHERE (:work_order_id IS NULL AND :asset_id IS NULL)
                   OR work_order_id = :work_order_id
                   OR asset_id = :asset_id
                   OR (work_order_id IS NULL AND asset_id IS NULL)
                ORDER BY embedding <=> CAST(:embedding AS extensions.vector)
                LIMIT :limit
                """
            )
            with self.engine.connect() as connection:
                records = connection.execute(statement, {
                    "work_order_id": work_order_id,
                    "asset_id": asset_id,
                    "embedding": vector,
                    "limit": limit,
                }).mappings().all()
            return [RetrievedChunk(**dict(record)) for record in records]
        except Exception as error:
            raise RetrievalError("Document retrieval failed") from error


@lru_cache
def get_document_retriever() -> DocumentRetriever:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RetrievalError("OpenAI embedding configuration is unavailable")
    model = os.getenv("OPENAI_EMBEDDING_MODEL", DEFAULT_EMBEDDING_MODEL)
    return DocumentRetriever(get_engine(), OpenAI(api_key=api_key), model)
