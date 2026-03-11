# app/services/embeddings.py
# DECISION: sentence-transformers (all-MiniLM-L6-v2) over OpenAI embeddings.
#
# Why sentence-transformers?
#   1. No API key needed — the model runs 100% locally. This is critical for a PoC
#      where we want zero external dependencies during the demo.
#   2. all-MiniLM-L6-v2 is a well-benchmarked model for semantic similarity tasks.
#      It produces 384-dimensional vectors — small enough for fast FAISS search,
#      meaningful enough for accurate retrieval on IT policy text.
#   3. In production on Azure, we'd swap this for Azure OpenAI text-embedding-3-small
#      (1536 dimensions, higher accuracy) without changing any surrounding code —
#      the embedding service is abstracted behind a single interface.
#
# Trade-off: all-MiniLM-L6-v2 is smaller than OpenAI's models. For highly technical
# or domain-specific queries, accuracy may be slightly lower. Acceptable for PoC.

import logging
import time
from typing import List
from sentence_transformers import SentenceTransformer
import numpy as np

logger = logging.getLogger(__name__)

# Singleton pattern — we load the model once at module import time.
# Loading takes ~2–5 seconds; we don't want that overhead per request.
_MODEL_NAME = "all-MiniLM-L6-v2"
_model: SentenceTransformer = None


def get_model() -> SentenceTransformer:
    """Lazy-load the embedding model (singleton)."""
    global _model
    if _model is None:
        logger.info(f'"Loading embedding model: {_MODEL_NAME}"')
        start = time.time()
        _model = SentenceTransformer(_MODEL_NAME)
        logger.info(f'"Embedding model loaded in {time.time() - start:.2f}s"')
    return _model


def embed_texts(texts: List[str]) -> np.ndarray:
    """
    Generate embeddings for a list of text strings.
    Returns a 2D numpy array of shape (len(texts), 384).
    
    Why batch encoding? It's ~3–5x faster than encoding one at a time,
    because the transformer can process multiple sequences in parallel.
    """
    model = get_model()
    start = time.time()
    
    # normalize_embeddings=True converts to unit vectors, which makes
    # cosine similarity equivalent to dot product — faster FAISS search.
    embeddings = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    
    elapsed = time.time() - start
    logger.info(f'"Embedded {len(texts)} texts in {elapsed:.3f}s"')
    
    return embeddings


def embed_query(query: str) -> np.ndarray:
    """Embed a single query string. Returns a 1D array of shape (384,)."""
    return embed_texts([query])[0]


def get_model_name() -> str:
    return _MODEL_NAME


def get_embedding_dimension() -> int:
    return 384
