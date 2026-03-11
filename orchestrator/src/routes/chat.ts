// src/routes/chat.ts
// Express router defining /api/chat and /api/debug endpoints.

import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import { logger } from "../utils/logger";
import { runAgent } from "../agent/orchestrator";
import { ChatRequest } from "../types";

const router = Router();

/**
 * POST /api/chat
 * Main chat endpoint. Accepts a user message and employee ID,
 * runs the agent, and returns a structured response with tools invoked and RAG context.
 */
router.post("/chat", async (req: Request, res: Response) => {
  const requestId = uuidv4();
  const requestStart = Date.now();

  const { message, employeeId }: ChatRequest = req.body;

  // Input validation
  if (!message || typeof message !== "string" || message.trim().length === 0) {
    return res.status(400).json({
      error: "Bad Request",
      detail: "Field 'message' is required and must be a non-empty string.",
    });
  }

  const resolvedEmployeeId = employeeId || "UNKNOWN";

  logger.info({
    event: "chat_request_received",
    requestId,
    employeeId: resolvedEmployeeId,
    message_length: message.length,
  });

  try {
    const { response } = await runAgent(message.trim(), resolvedEmployeeId, false);

    const totalMs = Date.now() - requestStart;
    logger.info({
      event: "chat_request_complete",
      requestId,
      latency_ms: totalMs,
      tools_invoked: response.tools_invoked.map((t) => t.tool),
      errors: response.errors,
    });

    return res.json(response);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    logger.error({ event: "chat_request_failed", requestId, error: errMsg });

    return res.status(500).json({
      answer: "An unexpected error occurred. Please contact IT directly at ext. 7777.",
      tools_invoked: [],
      rag_context: [],
      errors: [errMsg],
    });
  }
});

/**
 * POST /api/debug
 * Same as /api/chat but returns a verbose step-by-step execution trace.
 * Includes: each LLM call, each tool call with inputs/outputs, the system prompt,
 * token usage, and per-step latencies.
 * 
 * Use this endpoint to:
 *   - Diagnose why the agent called (or didn't call) a specific tool
 *   - Inspect the prompt sent to the LLM
 *   - Trace a full request from logs
 *   - Debug RAG retrieval quality (inspect chunk content and similarity scores)
 */
router.post("/debug", async (req: Request, res: Response) => {
  const requestId = uuidv4();
  const requestStart = Date.now();

  const { message, employeeId }: ChatRequest = req.body;

  if (!message || typeof message !== "string" || message.trim().length === 0) {
    return res.status(400).json({
      error: "Bad Request",
      detail: "Field 'message' is required.",
    });
  }

  const resolvedEmployeeId = employeeId || "UNKNOWN";

  logger.info({
    event: "debug_request_received",
    requestId,
    employeeId: resolvedEmployeeId,
  });

  try {
    const { response, debugData } = await runAgent(message.trim(), resolvedEmployeeId, true);

    const totalMs = Date.now() - requestStart;

    // Merge the chat response with debug-specific fields
    const debugResponse = {
      ...response,
      debug_trace: debugData.debug_trace ?? [],
      total_latency_ms: totalMs,
      prompt_sent_to_llm: debugData.prompt_sent_to_llm,
      token_usage: debugData.token_usage,
    };

    return res.json(debugResponse);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    logger.error({ event: "debug_request_failed", requestId, error: errMsg });

    return res.status(500).json({
      answer: "Debug request failed.",
      tools_invoked: [],
      rag_context: [],
      errors: [errMsg],
      debug_trace: [],
      total_latency_ms: Date.now() - requestStart,
    });
  }
});

export default router;
