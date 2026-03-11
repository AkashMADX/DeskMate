# app/services/ingestion.py
# DECISION: Chunking strategy — 300 tokens (~220 words) with 50-token (~37-word) overlap.
#
# Why 300 tokens per chunk?
#   - Too small (< 100 tokens): chunks lose surrounding context. A question about
#     "VPN disconnection on Wi-Fi" needs the full troubleshooting paragraph, not
#     just one sentence. Small chunks = poor retrieval quality.
#   - Too large (> 500 tokens): the LLM context window fills up quickly when we
#     inject top_k=3 chunks. Also, large chunks reduce precision — a chunk about
#     "VPN" AND "password reset" may be retrieved for either query when neither
#     is a great match.
#   - 300 tokens is the sweet spot for IT policy text: one coherent "topic unit"
#     (a procedure, a policy statement, or a troubleshooting set of steps) fits
#     in this window without spilling into unrelated content.
#
# Why 50-token overlap?
#   - Procedures often have context in the preceding sentence. If chunk boundary
#     falls mid-procedure, the overlap ensures the next chunk still has enough
#     context to be retrieved correctly.
#   - 50 tokens (~37 words) is ~1 sentence — enough for context continuity
#     without duplicating so much text that it inflates the index size meaningfully.
#
# Why section-aware splitting?
#   - The IT Handbook has natural section breaks (===). We respect these first,
#     then apply token-based chunking within sections.
#   - This prevents a chunk from spanning "VPN Troubleshooting" and "Password Reset"
#     which would confuse the embedding model and hurt retrieval precision.

import logging
import os
import re
import time
from typing import List, Dict, Any

from app.services.embeddings import embed_texts
from app.services.vector_store import vector_store_service

logger = logging.getLogger(__name__)

# Approximate token count: 1 token ≈ 0.75 words for English text.
# We work in word counts for simplicity (no tokenizer dependency needed).
CHUNK_SIZE_WORDS = 220   # ~300 tokens
CHUNK_OVERLAP_WORDS = 37  # ~50 tokens


def split_into_sections(text: str) -> List[Dict[str, str]]:
    """
    First-pass split: separate the document on section headers (=== lines).
    Returns list of {"title": str, "content": str}.
    
    Why split on sections first?
    IT policy documents have clear logical sections (VPN, Passwords, Software).
    A question about VPN should NEVER retrieve a chunk that spans VPN + Password
    content, even if they're adjacent in the document.
    """
    sections = []
    
    # Split on lines that are entirely = characters (our section dividers)
    parts = re.split(r'\n={10,}\n', text)
    
    for part in parts:
        part = part.strip()
        if not part:
            continue
        
        # Extract section title (first non-empty line after stripping)
        lines = part.split('\n')
        title = lines[0].strip() if lines else "Unknown Section"
        content = '\n'.join(lines[1:]).strip()
        
        if content:
            sections.append({"title": title, "content": content})
    
    return sections


def chunk_text(text: str, source_section: str) -> List[Dict[str, Any]]:
    """
    Second-pass split: within a section, chunk by word count with overlap.
    Returns list of chunk dicts ready for embedding.
    """
    words = text.split()
    chunks = []
    start = 0
    chunk_index = 0

    while start < len(words):
        end = min(start + CHUNK_SIZE_WORDS, len(words))
        chunk_words = words[start:end]
        chunk_text_str = ' '.join(chunk_words)
        
        # Skip chunks that are too short to be meaningful (< 20 words)
        # These are usually section headers or stray formatting artifacts.
        if len(chunk_words) >= 20:
            chunks.append({
                "text": chunk_text_str,
                "source": source_section,
                "chunk_index": chunk_index,
                "word_count": len(chunk_words),
            })
            chunk_index += 1
        
        # Advance start by CHUNK_SIZE - OVERLAP to create the sliding window.
        # If we're at the end, break to avoid an infinite loop.
        if end >= len(words):
            break
        start += (CHUNK_SIZE_WORDS - CHUNK_OVERLAP_WORDS)

    return chunks


async def ingest_file(file_path: str) -> Dict[str, Any]:
    """
    Full ingestion pipeline:
    1. Read file
    2. Split into sections
    3. Chunk each section
    4. Generate embeddings in batch
    5. Store in FAISS
    6. Return stats
    """
    start_time = time.time()
    
    logger.info(f'"Starting ingestion of file: {file_path}"')
    
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {file_path}")
    
    with open(file_path, 'r', encoding='utf-8') as f:
        raw_text = f.read()
    
    logger.info(f'"File read: {len(raw_text)} characters"')
    
    # Step 1: Section-aware split
    sections = split_into_sections(raw_text)
    logger.info(f'"Split into {len(sections)} sections"')
    
    # Step 2: Chunk each section
    all_chunks = []
    for section in sections:
        section_chunks = chunk_text(section["content"], source_section=section["title"])
        all_chunks.extend(section_chunks)
    
    logger.info(f'"Total chunks created: {len(all_chunks)} (chunk_size={CHUNK_SIZE_WORDS} words, overlap={CHUNK_OVERLAP_WORDS} words)"')
    
    if not all_chunks:
        raise ValueError("No chunks were created from the document. Check file content.")
    
    # Step 3: Reset store and embed all chunks in a single batch call
    # Batch embedding is significantly faster than per-chunk calls.
    vector_store_service.reset()
    
    chunk_texts = [c["text"] for c in all_chunks]
    embeddings = embed_texts(chunk_texts)  # shape: (N, 384)
    
    # Step 4: Store in FAISS with metadata
    metadata = [
        {
            "text": c["text"],
            "source": os.path.basename(file_path),
            "chunk_index": c["chunk_index"],
        }
        for c in all_chunks
    ]
    vector_store_service.add_embeddings(embeddings, metadata)
    
    elapsed = time.time() - start_time
    
    logger.info(
        f'"Ingestion complete: {{"file": "{file_path}", "chunks": {len(all_chunks)}, '
        f'"sections": {len(sections)}, "time_seconds": {elapsed:.2f}}}"'
    )
    
    return {
        "status": "success",
        "chunks_created": len(all_chunks),
        "sections_found": len(sections),
        "file_path": file_path,
        "embedding_model": "all-MiniLM-L6-v2",
        "time_taken_seconds": round(elapsed, 3),
    }
