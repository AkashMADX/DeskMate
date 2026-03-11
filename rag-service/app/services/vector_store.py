# app/services/vector_store.py
# DECISION: FAISS (Facebook AI Similarity Search) over ChromaDB or Pinecone.
#
# Why FAISS?
#   1. Pure in-memory, no server process to manage. ChromaDB spins up its own
#      server or requires a persistent DB file; FAISS is just a Python library.
#      For a single-service PoC, lower operational overhead matters.
#   2. FAISS IndexFlatIP (inner product on normalized vectors = cosine similarity)
#      is exact search — no approximation. For our small corpus (< 10,000 chunks),
#      exact search is fast enough and gives deterministic, reproducible results
#      during the demo. ANN (approximate) indexes are for million-scale corpora.
#   3. In production on Azure, we'd replace FAISS with Azure AI Search (vector index).
#      The switch would only touch this file — the rest of the codebase stays the same.
#
# Trade-off vs ChromaDB: FAISS doesn't persist to disk automatically. We re-ingest
# on startup if the store is empty. For a PoC this is acceptable. For production,
# we'd use Azure AI Search with persistent indexing.

import logging
import time
from typing import List, Tuple, Optional
import numpy as np
import faiss

from app.services.embeddings import get_embedding_dimension

logger = logging.getLogger(__name__)


class VectorStoreService:
    """
    Manages the FAISS index and the metadata (raw text chunks) associated with each vector.
    FAISS only stores vectors, not text — we keep a parallel list of chunk metadata.
    """

    def __init__(self):
        dim = get_embedding_dimension()  # 384 for all-MiniLM-L6-v2
        
        # IndexFlatIP: exact inner product search.
        # Since embeddings are L2-normalized, inner product == cosine similarity.
        # This gives us similarity scores in [-1, 1], where 1 = identical.
        self.index = faiss.IndexFlatIP(dim)
        
        # Parallel metadata list: index i in this list corresponds to vector i in FAISS.
        self.chunks: List[dict] = []  # each dict: {"text": str, "source": str, "chunk_index": int}
        
        logger.info('"FAISS IndexFlatIP initialized (cosine similarity via normalized embeddings)"')

    def add_embeddings(self, embeddings: np.ndarray, chunk_metadata: List[dict]):
        """
        Add a batch of embeddings and their corresponding metadata to the index.
        embeddings: shape (N, 384), dtype float32.
        chunk_metadata: list of N dicts with keys: text, source, chunk_index.
        """
        if embeddings.dtype != np.float32:
            embeddings = embeddings.astype(np.float32)
        
        self.index.add(embeddings)
        self.chunks.extend(chunk_metadata)
        
        logger.info(f'"Added {len(chunk_metadata)} vectors. Total vectors in index: {self.index.ntotal}"')

    def search(self, query_embedding: np.ndarray, top_k: int) -> List[Tuple[dict, float]]:
        """
        Perform semantic similarity search.
        Returns list of (chunk_metadata, similarity_score) tuples, sorted descending by score.
        """
        if self.index.ntotal == 0:
            logger.warning('"Search called on empty index — returning empty results"')
            return []

        query = query_embedding.astype(np.float32).reshape(1, -1)
        
        # FAISS returns distances and indices. For IndexFlatIP, distances ARE the similarity scores.
        actual_k = min(top_k, self.index.ntotal)
        distances, indices = self.index.search(query, actual_k)
        
        results = []
        for dist, idx in zip(distances[0], indices[0]):
            if idx == -1:  # FAISS returns -1 for unfilled slots
                continue
            results.append((self.chunks[idx], float(dist)))
        
        return results

    def get_chunk_count(self) -> int:
        return self.index.ntotal

    def reset(self):
        """Clear the index and metadata. Used before re-ingestion."""
        dim = get_embedding_dimension()
        self.index = faiss.IndexFlatIP(dim)
        self.chunks = []
        logger.info('"Vector store reset"')

    def get_stats(self) -> dict:
        return {
            "chunk_count": self.index.ntotal,
            "embedding_dimension": get_embedding_dimension(),
            "index_type": "IndexFlatIP (exact cosine similarity)",
        }


# Singleton instance — shared across all requests in the same process.
vector_store_service = VectorStoreService()
