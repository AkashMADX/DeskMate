// src/agent/ragClient.ts
// HTTP client for communicating with the Python RAG microservice.
//
// DECISION: Axios over fetch (native) for HTTP calls between services.
// Why Axios?
//   - Built-in timeout support (critical: if RAG service hangs, we need a timeout)
//   - Automatic JSON serialization/deserialization
//   - Better error objects (response status is included in the thrown Error)
//   - In production, we'd add retry logic with exponential backoff here

import axios, { AxiosError } from "axios";
import { logger } from "../utils/logger";
import { RagQueryResponse, RagChunk } from "../types";

const RAG_SERVICE_URL = process.env.RAG_SERVICE_URL || "http://localhost:8000";
const RAG_TIMEOUT_MS = parseInt(process.env.RAG_TIMEOUT_MS || "10000", 10);

const ragClient = axios.create({
  baseURL: RAG_SERVICE_URL,
  timeout: RAG_TIMEOUT_MS,
  headers: { "Content-Type": "application/json" },
});

/**
 * Query the Python RAG service for relevant knowledge base chunks.
 * Returns an array of chunks with similarity scores, or throws with a clear error message.
 * 
 * The TypeScript orchestrator calls this whenever the agent determines that
 * knowledge retrieval is needed (the LLM has a "rag_query" tool available and
 * will call it with an optimized search query derived from the user's message).
 */
export async function queryRag(
  query: string,
  topK: number = 3
): Promise<{ chunks: RagChunk[]; latencyMs: number; chunksSearched: number }> {
  const start = Date.now();

  logger.info({
    event: "rag_call_start",
    query,
    top_k: topK,
    rag_url: RAG_SERVICE_URL,
  });

  try {
    const response = await ragClient.post<RagQueryResponse>("/rag/query", {
      query,
      top_k: topK,
    });

    const latencyMs = Date.now() - start;

    logger.info({
      event: "rag_call_complete",
      query,
      results_count: response.data.results.length,
      top_similarity: response.data.results[0]?.similarity ?? 0,
      latency_ms: latencyMs,
    });

    return {
      chunks: response.data.results,
      latencyMs,
      chunksSearched: response.data.chunks_searched,
    };
  } catch (error) {
    const latencyMs = Date.now() - start;

    if (error instanceof AxiosError) {
      if (error.code === "ECONNREFUSED" || error.code === "ECONNABORTED") {
        // RAG service is down — this is a handled failure scenario
        logger.error({
          event: "rag_service_unavailable",
          error: error.message,
          latency_ms: latencyMs,
        });
        throw new Error(
          "RAG_SERVICE_UNAVAILABLE: The knowledge retrieval service is currently unavailable. " +
          "I can still help with ticket management, but I cannot search the IT Handbook right now."
        );
      }

      if (error.response?.status === 500) {
        logger.error({
          event: "rag_service_error",
          status: error.response.status,
          data: error.response.data,
          latency_ms: latencyMs,
        });
        throw new Error(`RAG_SERVICE_ERROR: Knowledge service returned an error: ${JSON.stringify(error.response.data)}`);
      }
    }

    logger.error({
      event: "rag_call_failed",
      error: String(error),
      latency_ms: latencyMs,
    });
    throw error;
  }
}

/** Check if the RAG service is healthy and has chunks loaded. */
export async function checkRagHealth(): Promise<{ healthy: boolean; chunkCount: number }> {
  try {
    const response = await ragClient.get("/rag/health", { timeout: 3000 });
    return {
      healthy: response.data.index_ready === true,
      chunkCount: response.data.chunk_count ?? 0,
    };
  } catch {
    return { healthy: false, chunkCount: 0 };
  }
}
