CREATE TABLE IF NOT EXISTS rag.document_chunks (
    chunk_id VARCHAR(30) PRIMARY KEY,
    document_id VARCHAR(30) NOT NULL UNIQUE,
    document_type VARCHAR(40) NOT NULL,
    work_order_id VARCHAR(20),
    asset_id VARCHAR(20),
    content TEXT NOT NULL,
    content_hash CHAR(64) NOT NULL,
    embedding extensions.vector(1536) NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS document_chunks_work_order_id_idx
    ON rag.document_chunks (work_order_id);

CREATE INDEX IF NOT EXISTS document_chunks_asset_id_idx
    ON rag.document_chunks (asset_id);
