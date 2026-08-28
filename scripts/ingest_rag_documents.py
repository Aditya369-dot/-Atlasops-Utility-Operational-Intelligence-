"""Initialize pgvector storage and ingest AtlasOps synthetic documents once."""

from __future__ import annotations

import hashlib
import json
import os
import sys
from pathlib import Path
from typing import Any

import psycopg
from dotenv import load_dotenv
from openai import OpenAI


PROJECT_ROOT = Path(__file__).resolve().parents[1]
CORPUS_FILE = PROJECT_ROOT / "data" / "documents" / "v1" / "documents.jsonl"
SQL_FILES = (
    PROJECT_ROOT / "db" / "rag" / "create_rag_schema.sql",
    PROJECT_ROOT / "db" / "rag" / "create_document_chunks.sql",
)
DEFAULT_EMBEDDING_MODEL = "text-embedding-3-small"
EMBEDDING_DIMENSIONS = 1536


def load_documents(path: Path = CORPUS_FILE) -> list[dict[str, Any]]:
    documents = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    required = {"document_id", "document_type", "title", "text"}
    if any(not required.issubset(document) for document in documents):
        raise ValueError("Synthetic document corpus contains invalid records")
    if len({document["document_id"] for document in documents}) != len(documents):
        raise ValueError("Synthetic document IDs must be unique")
    return documents


def build_chunks(documents: list[dict[str, Any]]) -> list[dict[str, Any]]:
    chunks = []
    for document in documents:
        content = document["text"].strip()
        chunks.append({
            "chunk_id": f"CHUNK-{document['document_id']}",
            "document_id": document["document_id"],
            "document_type": document["document_type"],
            "work_order_id": document.get("work_order_id"),
            "asset_id": document.get("asset_id"),
            "content": content,
            "content_hash": hashlib.sha256(content.encode("utf-8")).hexdigest(),
            "metadata": {"title": document["title"]},
        })
    return chunks


def vector_text(values: list[float]) -> str:
    if len(values) != EMBEDDING_DIMENSIONS:
        raise ValueError(f"Embedding must contain {EMBEDDING_DIMENSIONS} values")
    return "[" + ",".join(str(value) for value in values) + "]"


def main() -> int:
    load_dotenv(PROJECT_ROOT / ".env.local", override=False)
    database_url = os.getenv("DATABASE_URL")
    api_key = os.getenv("OPENAI_API_KEY")
    embedding_model = os.getenv("OPENAI_EMBEDDING_MODEL", DEFAULT_EMBEDDING_MODEL)
    if not database_url or not api_key:
        print("Error: DATABASE_URL and OPENAI_API_KEY are required.", file=sys.stderr)
        return 1

    try:
        chunks = build_chunks(load_documents())
        with psycopg.connect(database_url) as connection:
            with connection.cursor() as cursor:
                for sql_file in SQL_FILES:
                    cursor.execute(sql_file.read_text(encoding="utf-8"))
                cursor.execute("SELECT chunk_id, content_hash FROM rag.document_chunks")
                existing = dict(cursor.fetchall())
                pending = [
                    chunk for chunk in chunks
                    if existing.get(chunk["chunk_id"]) != chunk["content_hash"]
                ]
                if pending:
                    response = OpenAI(api_key=api_key).embeddings.create(
                        model=embedding_model,
                        input=[chunk["content"] for chunk in pending],
                    )
                    if len(response.data) != len(pending):
                        raise RuntimeError("Embedding response count did not match chunks")
                    for chunk, embedding in zip(pending, response.data, strict=True):
                        cursor.execute(
                            """
                            INSERT INTO rag.document_chunks (
                                chunk_id, document_id, document_type,
                                work_order_id, asset_id, content, content_hash,
                                embedding, metadata
                            ) VALUES (
                                %(chunk_id)s, %(document_id)s, %(document_type)s,
                                %(work_order_id)s, %(asset_id)s, %(content)s,
                                %(content_hash)s,
                                CAST(%(embedding)s AS extensions.vector),
                                %(metadata)s::jsonb
                            )
                            ON CONFLICT (chunk_id) DO UPDATE SET
                                document_type = EXCLUDED.document_type,
                                work_order_id = EXCLUDED.work_order_id,
                                asset_id = EXCLUDED.asset_id,
                                content = EXCLUDED.content,
                                content_hash = EXCLUDED.content_hash,
                                embedding = EXCLUDED.embedding,
                                metadata = EXCLUDED.metadata
                            """,
                            {**chunk, "embedding": vector_text(embedding.embedding), "metadata": json.dumps(chunk["metadata"])},
                        )
                cursor.execute("SELECT COUNT(*) FROM rag.document_chunks")
                total = cursor.fetchone()[0]
        print(f"Synthetic documents: {len(chunks)}")
        print(f"Chunks embedded or updated: {len(pending)}")
        print(f"Chunks stored: {total}")
        print(f"Embedding model: {embedding_model}")
        return 0
    except (OSError, ValueError, RuntimeError, psycopg.Error):
        print("Error: RAG ingestion failed. Verify configuration, corpus, and pgvector availability.", file=sys.stderr)
        return 1
    except Exception:
        print("Error: embedding generation failed.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
