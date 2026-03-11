# app/main.py
# Entry point for the DeskMate Python RAG microservice.
# FastAPI was chosen over Flask because it provides:
#   - Native async support (important for concurrent embedding requests)
#   - Automatic OpenAPI/Swagger docs (helps in debugging )
#   - Pydantic validation built-in (cleaner request/response handling)

import logging
import time
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import DEFAULT_HANDBOOK_PATH
from app.routers import rag
from app.services.vector_store import vector_store_service

# Structured JSON logging — mirrors what we'd ship to Azure Monitor in production.
# Using a custom format so each log line is parseable by log aggregators.
logging.basicConfig(
    level=logging.INFO,
    format='{"time": "%(asctime)s", "level": "%(levelname)s", "service": "rag-service", "message": %(message)s}',
)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="DeskMate RAG Microservice",
    description="Handles document ingestion, embedding generation, and semantic retrieval for the DeskMate IT Help Desk.",
    version="1.0.0",
)

# Allow the TypeScript orchestrator (running on port 4000) to call this service.
# In production this would be locked to the internal service mesh, not open to all origins.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:4000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(rag.router, prefix="/rag", tags=["RAG"])


@app.on_event("startup")
async def startup_event():
    """
    On startup, auto-ingest the IT Handbook if the vector store is empty.
    This means the service is self-bootstrapping — no manual setup step needed.
    For production, ingestion would be triggered by a CI/CD pipeline or SharePoint webhook.
    """
    logger.info('"Starting DeskMate RAG Service..."')
    
    chunk_count = vector_store_service.get_chunk_count()
    if chunk_count == 0:
        logger.info('"Vector store is empty. Auto-ingesting IT_Handbook.txt..."')
        try:
            from app.services.ingestion import ingest_file
            result = await ingest_file(str(DEFAULT_HANDBOOK_PATH))
            logger.info(f'"Auto-ingestion complete. Chunks created: {result["chunks_created"]}"')
        except Exception as e:
            logger.error(f'"Auto-ingestion failed: {str(e)}"')
    else:
        logger.info(f'"Vector store already has {chunk_count} chunks. Skipping auto-ingest."')


@app.get("/")
async def root():
    return {"service": "DeskMate RAG Microservice", "status": "running", "version": "1.0.0"}
