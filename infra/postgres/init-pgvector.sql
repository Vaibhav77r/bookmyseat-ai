CREATE EXTENSION IF NOT EXISTS vector;

-- Optional semantic embedding table for Sentence-Transformers + pgvector similarity search
CREATE TABLE IF NOT EXISTS event_embeddings (
    event_id VARCHAR(64) PRIMARY KEY,
    model_name VARCHAR(80) NOT NULL DEFAULT 'all-MiniLM-L6-v2',
    embedding vector(384),
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_event_embeddings_hnsw
    ON event_embeddings USING hnsw (embedding vector_cosine_ops);
