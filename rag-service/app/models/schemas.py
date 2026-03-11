# app/models/schemas.py
# Pydantic models ensure every request and response is validated at runtime.
# This catches malformed payloads from the TypeScript orchestrator early,
# rather than letting invalid data propagate into embedding/retrieval logic.

from pydantic import BaseModel, Field
from typing import List, Optional

from app.config import DEFAULT_HANDBOOK_REL_PATH

class IngestRequest(BaseModel):
    file_path: Optional[str] = Field(
        default=str(DEFAULT_HANDBOOK_REL_PATH),
        description="Path to the document to ingest. Defaults to the IT Handbook."
    )


class IngestResponse(BaseModel):
    status: str
    chunks_created: int
    file_path: str
    embedding_model: str
    time_taken_seconds: float


class QueryRequest(BaseModel):
    query: str = Field(..., description="Natural language query to search for.")
    top_k: int = Field(default=3, ge=1, le=10, description="Number of chunks to return.")


class ChunkResult(BaseModel):
    chunk: str
    source: str
    similarity: float
    chunk_index: int


class QueryResponse(BaseModel):
    results: List[ChunkResult]
    query: str
    time_taken_seconds: float
    chunks_searched: int


class HealthResponse(BaseModel):
    status: str
    chunk_count: int
    embedding_model: str
    vector_store_type: str
    index_ready: bool
