# app/routers/rag.py
# FastAPI router defining all /rag/* endpoints.
# Each endpoint is async — FastAPI runs them in an async event loop,
# so embedding calls (which are CPU-bound) get offloaded correctly.

import logging
import time
from fastapi import APIRouter, HTTPException

from app.config import resolve_ingest_path
from app.models.schemas import (
    IngestRequest, IngestResponse,
    QueryRequest, QueryResponse,
    HealthResponse,
)
from app.services.ingestion import ingest_file
from app.services.retrieval import retrieve
from app.services.vector_store import vector_store_service
from app.services.embeddings import get_model_name, get_embedding_dimension

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/ingest", response_model=IngestResponse)
async def ingest_document(request: IngestRequest):
    """
    Ingest a document into the vector store.
    Accepts a file path, chunks the document, generates embeddings, and stores them.
    Resets the existing index before ingestion (full re-index strategy).
    
    Why full re-index vs incremental?
    For a PoC with a single static document, full re-index is simpler and safer.
    In production, we'd use Azure AI Search's incremental indexing API to avoid
    downtime during re-indexing of large corpora.
    """
    start = time.time()
    resolved_path = resolve_ingest_path(request.file_path)
    logger.info(f'"Ingest request received for: {resolved_path}"')
    
    try:
        result = await ingest_file(str(resolved_path))
        return IngestResponse(
            status=result["status"],
            chunks_created=result["chunks_created"],
            file_path=result["file_path"],
            embedding_model=result["embedding_model"],
            time_taken_seconds=result["time_taken_seconds"],
        )
    except FileNotFoundError as e:
        logger.error(f'"Ingest failed - file not found: {str(e)}"')
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.error(f'"Ingest failed with unexpected error: {str(e)}"')
        raise HTTPException(status_code=500, detail=f"Ingestion failed: {str(e)}")


@router.post("/query", response_model=QueryResponse)
async def query_knowledge_base(request: QueryRequest):
    """
    Perform semantic search against the vector store.
    
    Returns top_k most semantically similar chunks to the query,
    with similarity scores for transparency.
    
    The TypeScript orchestrator calls this endpoint when the agent
    determines that knowledge retrieval is needed. The returned chunks
    are injected into the LLM prompt as context.
    """
    logger.info(f'"Query request: {{"query": "{request.query}", "top_k": {request.top_k}}}"')
    
    if vector_store_service.get_chunk_count() == 0:
        # Graceful degradation: don't crash, inform the caller
        logger.warning('"Query on empty index — returning empty results with explanation"')
        return QueryResponse(
            results=[],
            query=request.query,
            time_taken_seconds=0.0,
            chunks_searched=0,
        )
    
    try:
        response = await retrieve(request.query, top_k=request.top_k)
        return response
    except Exception as e:
        logger.error(f'"Query failed: {str(e)}"')
        raise HTTPException(status_code=500, detail=f"Retrieval failed: {str(e)}")


@router.get("/health", response_model=HealthResponse)
async def health_check():
    """
    Returns the current state of the vector store.
    Useful for the TypeScript service to check if RAG is ready before forwarding queries.
    Also used in the debug endpoint to include RAG health in execution traces.
    """
    stats = vector_store_service.get_stats()
    
    return HealthResponse(
        status="healthy" if stats["chunk_count"] > 0 else "empty",
        chunk_count=stats["chunk_count"],
        embedding_model=get_model_name(),
        vector_store_type="FAISS IndexFlatIP (in-memory, cosine similarity)",
        index_ready=stats["chunk_count"] > 0,
    )
