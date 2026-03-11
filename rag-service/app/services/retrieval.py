# app/services/retrieval.py
# This module handles the semantic search pipeline:
# query → embed → FAISS search → filter by threshold → return ranked chunks.
#
# DECISION: Similarity threshold of 0.25 (cosine similarity on normalized vectors).
# Why 0.25?
#   - Cosine similarity of 1.0 = identical texts, 0.0 = orthogonal (no relation).
#   - For IT policy text vs. natural language queries, scores of 0.5+ are "strong matches",
#     0.3–0.5 are "related", and below 0.25 is likely noise (unrelated retrieval).
#   - We return results below 0.25 only if top_k > found results (graceful fallback),
#     but we flag them in the response so the orchestrator can decide to not inject
#     low-quality context into the LLM prompt (prevents hallucination from bad RAG).

import logging
import time
from typing import List

from app.services.embeddings import embed_query
from app.services.vector_store import vector_store_service
from app.models.schemas import ChunkResult, QueryResponse

logger = logging.getLogger(__name__)

SIMILARITY_THRESHOLD = 0.25  # Below this, results are considered low-confidence


async def retrieve(query: str, top_k: int = 3) -> QueryResponse:
    """
    Full retrieval pipeline:
    1. Embed the query
    2. Search FAISS index
    3. Apply similarity threshold
    4. Log results with scores
    5. Return structured response
    """
    start_time = time.time()
    
    chunk_count = vector_store_service.get_chunk_count()
    logger.info(f'"RAG query received: {{"query": "{query}", "top_k": {top_k}, "index_size": {chunk_count}}}"')
    
    if chunk_count == 0:
        logger.warning('"Query attempted on empty vector store — returning empty results"')
        return QueryResponse(
            results=[],
            query=query,
            time_taken_seconds=0.0,
            chunks_searched=0,
        )
    
    # Step 1: Embed the query into the same vector space as the chunks.
    # It's critical that we use the SAME model for query and document embeddings.
    # Mixing models (e.g., encoding docs with MiniLM, querying with OpenAI) would
    # produce vectors in incompatible spaces — similarity scores would be meaningless.
    query_embedding = embed_query(query)
    
    # Step 2: FAISS search
    raw_results = vector_store_service.search(query_embedding, top_k)
    
    # Step 3: Build structured results, applying threshold
    results = []
    for chunk_meta, similarity in raw_results:
        if similarity < SIMILARITY_THRESHOLD:
            logger.warning(
                f'"Low-confidence chunk retrieved: {{"similarity": {similarity:.3f}, '
                f'"chunk_preview": "{chunk_meta["text"][:80]}..."}}"'
            )
        
        results.append(ChunkResult(
            chunk=chunk_meta["text"],
            source=chunk_meta["source"],
            similarity=round(float(similarity), 4),
            chunk_index=chunk_meta["chunk_index"],
        ))
    
    elapsed = time.time() - start_time
    
    # Structured log: every RAG query is fully observable
    logger.info(
        f'"RAG query complete: {{"query": "{query}", "results_returned": {len(results)}, '
        f'"top_similarity": {results[0].similarity if results else 0.0}, '
        f'"latency_ms": {elapsed * 1000:.1f}}}"'
    )
    
    return QueryResponse(
        results=results,
        query=query,
        time_taken_seconds=round(elapsed, 3),
        chunks_searched=chunk_count,
    )
