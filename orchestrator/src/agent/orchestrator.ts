// src/agent/orchestrator.ts
// DECISION: Custom agentic loop with LangChain.js (ChatGroq wrapper).
//
// Why custom orchestration (even with LangChain)?
//   1. Framework transparency: every reasoning step is explicit in this file.
//   2. Full observability: each LLM/tool event is captured for /api/debug.
//   3. Deterministic flow control: ticket checks, retries, and max-iteration guard stay ours.
//   4. Smaller LLM plumbing: LangChain handles provider message/tool serialization for Groq.
//
// Trade-off: We implement retry logic, message history management, and tool dispatch
// ourselves. This is more code than using Mastra, but it's code we fully own and can
// explain line by line.
//
// Agent Loop (agentic reasoning pattern):
//   1. Build system prompt + inject conversation history
//   2. Call LLM with tool definitions
//   3. If LLM responds with tool_calls → execute each tool → append results → loop back to 2
//   4. If LLM responds with text only → that's the final answer → return it
//   5. Max iterations = 5 to prevent infinite loops

import { ChatGroq } from "@langchain/groq";
import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from "@langchain/core/messages";
import { logger } from "../utils/logger";
import { TOOL_DEFINITIONS } from "./toolDefinitions";
import { queryRag } from "./ragClient";
import {
  getEmployeeTickets,
  createSupportTicket,
  checkSoftwareEntitlement,
} from "../tools/internalTools";
import {
  ChatResponse,
  DebugResponse,
  DebugStep,
  LlmMessage,
  LlmToolCall,
  ToolInvocation,
  RagChunk,
} from "../types";

// llama-3.1-70b-versatile: best open-source model available on Groq for tool calling.
// It supports parallel tool calls and follows complex system prompts reliably.
// Alternative: mixtral-8x7b-32768 (longer context, but weaker tool calling).
const LLM_MODEL = process.env.LLM_MODEL || "llama-3.3-70b-versatile";

const llmWithTools = new ChatGroq({
  apiKey: process.env.GROQ_API_KEY,
  model: LLM_MODEL,
  temperature: 0.1,
  maxTokens: 1024,
}).bindTools(TOOL_DEFINITIONS as any, {
  tool_choice: "auto",
  max_tokens: 1024,
});

// Maximum agent loop iterations before forcing a final response.
// Prevents runaway loops on edge cases (e.g., LLM repeatedly calls tools in a cycle).
const MAX_ITERATIONS = 5;
const RAG_RELEVANCE_THRESHOLD = 0.35;

function buildSystemPrompt(employeeId: string): string {
  return `You are DeskMate, an AI IT Help Desk Assistant for Black Box Network Services.
Your job is to help employees resolve IT issues efficiently using the tools available to you.

Employee Context:
- Employee ID: ${employeeId}
- Current date/time: ${new Date().toISOString()}

Your Capabilities:
1. Search the IT Knowledge Base (rag_query) for policies, procedures, and troubleshooting guides
2. Retrieve an employee's existing support tickets (getEmployeeTickets)
3. Create new support tickets (createSupportTicket)
4. Check software entitlements (checkSoftwareEntitlement)

Behaviour Rules:
- ALWAYS search the IT Knowledge Base (rag_query) when the user asks about IT policies, VPN, passwords, software, hardware, remote work, or MFA — even if you think you know the answer. The handbook is the authoritative source.
- ALWAYS call getEmployeeTickets BEFORE createSupportTicket to check for duplicate tickets.
- NEVER call createSupportTicket unless you have ALL of the following from the user's message: (1) a specific issue description, (2) enough detail for a meaningful subject line that includes the affected system/app, and (3) a priority level. If any are missing, ask for clarification BEFORE calling any ticket tool.
- If rag_query returns results but NONE of them directly answer the user's specific question, say explicitly: "The IT Handbook does not contain a specific policy on [topic]."
- Do NOT infer, extrapolate, or construct an answer from loosely related chunks. A chunk about general device usage does NOT answer questions about specific apps or websites.
- If rag_query returns no results, say so honestly. If the top chunk similarity is below ${RAG_RELEVANCE_THRESHOLD.toFixed(2)}, treat it as no relevant result even if chunks were returned.
- For non-IT questions (weather, sports, personal advice), politely redirect: "I'm only able to help with IT-related questions."
- Be concise, professional, and helpful. Reference specific policy sections when relevant.
- When citing the handbook, say "According to the IT Handbook:" to be transparent about the source.
- Use API-native tool calls only. Do not emit pseudo-tags like <function=...> in plain text.

Response Format:
- Provide a clear, actionable answer.
- If you created a ticket, confirm the ticket ID and expected response time.
- If you looked up tickets, summarize what you found.
- If the handbook had no relevant information, acknowledge the gap.`;
}

/** Execute a single tool call by name, routing to the appropriate function. */
async function executeTool(
  toolName: string,
  args: Record<string, unknown>,
  employeeId: string
): Promise<{ output: unknown; latencyMs: number; error?: string }> {
  const start = Date.now();

  try {
    let output: unknown;

    switch (toolName) {
      case "rag_query": {
        const query = typeof args.query === "string" ? args.query.trim() : "";
        if (!query) {
          throw new Error("query is required for rag_query.");
        }

        const rawTopK = args.top_k;
        const parsedTopK =
          typeof rawTopK === "number" ? rawTopK : parseInt(String(rawTopK ?? "3"), 10);
        const topK = Number.isFinite(parsedTopK) && parsedTopK > 0 ? parsedTopK : 3;

        const ragResult = await queryRag(query, topK);
        const topSimilarity = ragResult.chunks[0]?.similarity ?? 0;
        const hasRelevantResults =
          ragResult.chunks.length > 0 && topSimilarity >= RAG_RELEVANCE_THRESHOLD;

        output = {
          results: hasRelevantResults ? ragResult.chunks : [],
          chunks_searched: ragResult.chunksSearched,
          top_similarity: topSimilarity,
          relevance_threshold: RAG_RELEVANCE_THRESHOLD,
          relevance_filtered: ragResult.chunks.length > 0 && !hasRelevantResults,
        };
        break;
      }

      case "getEmployeeTickets": {
        // Use the request-level employeeId if the LLM omits it (safety fallback)
        const empId =
          typeof args.employeeId === "string" && args.employeeId.trim()
            ? args.employeeId
            : employeeId;
        output = await getEmployeeTickets(empId);
        break;
      }

      case "createSupportTicket": {
        // Validate required fields before calling the tool
        const subject = typeof args.subject === "string" ? args.subject : "";
        const description = typeof args.description === "string" ? args.description : "";
        const priority = typeof args.priority === "string" ? args.priority : "";
        const toolEmployeeId =
          typeof args.employeeId === "string" && args.employeeId.trim()
            ? args.employeeId
            : employeeId;

        if (!subject || !description || !priority) {
          throw new Error(
            "Missing required fields for ticket creation: subject, description, and priority are all required."
          );
        }
        output = await createSupportTicket({
          employeeId: toolEmployeeId,
          subject,
          description,
          priority: priority as "Low" | "Medium" | "High" | "Critical",
        });
        break;
      }

      case "checkSoftwareEntitlement": {
        const softwareName = typeof args.softwareName === "string" ? args.softwareName : "";
        if (!softwareName) {
          throw new Error("softwareName is required for checkSoftwareEntitlement.");
        }
        const toolEmployeeId =
          typeof args.employeeId === "string" && args.employeeId.trim()
            ? args.employeeId
            : employeeId;
        output = await checkSoftwareEntitlement(
          toolEmployeeId,
          softwareName
        );
        break;
      }

      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }

    return { output, latencyMs: Date.now() - start };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const errorMsg = err instanceof Error ? err.message : String(err);
    logger.warn({ event: "tool_error", tool: toolName, error: errorMsg });
    return { output: null, latencyMs, error: errorMsg };
  }
}

function extractFailedGenerationToolCall(
  errorMessage: string
): { toolName: string; args: Record<string, unknown> } | null {
  const normalized = errorMessage.replace(/\\"/g, '"').replace(/\\n/g, " ");
  const match = normalized.match(/<function=([a-zA-Z0-9_]+)\s*(\{[\s\S]*?\})<\/function>/);
  if (!match) {
    return null;
  }

  const toolName = match[1];
  const rawArgs = match[2];

  try {
    const parsed = JSON.parse(rawArgs);
    if (parsed && typeof parsed === "object") {
      return { toolName, args: parsed as Record<string, unknown> };
    }
    return { toolName, args: {} };
  } catch {
    return { toolName, args: {} };
  }
}

function parseToolArgs(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function parseJsonObject(value: string): Record<string, unknown> {
  try {
    return parseToolArgs(JSON.parse(value));
  } catch {
    return {};
  }
}

function toLangChainMessages(messages: LlmMessage[]): BaseMessage[] {
  return messages.map((msg) => {
    if (msg.role === "system") {
      return new SystemMessage(msg.content ?? "");
    }
    if (msg.role === "user") {
      return new HumanMessage(msg.content ?? "");
    }
    if (msg.role === "tool") {
      return new ToolMessage({
        content: msg.content ?? "",
        tool_call_id: msg.tool_call_id ?? "",
        name: msg.name,
      });
    }

    const toolCalls =
      msg.tool_calls?.map((tc) => ({
        id: tc.id,
        name: tc.function.name,
        args: parseJsonObject(tc.function.arguments || "{}"),
        type: "tool_call" as const,
      })) ?? [];

    return new AIMessage({
      content: msg.content ?? "",
      tool_calls: toolCalls,
    });
  });
}

function toLlmToolCalls(
  toolCalls: Array<{ id?: string; name?: string; args?: unknown }>
): LlmToolCall[] {
  return toolCalls
    .filter((tc) => typeof tc.name === "string" && tc.name.length > 0)
    .map((tc, idx) => ({
      id: tc.id ?? `call_${Date.now()}_${idx}`,
      type: "function",
      function: {
        name: tc.name as string,
        arguments: JSON.stringify(parseToolArgs(tc.args)),
      },
    }));
}

/**
 * Main agent orchestration function.
 * 
 * Runs the agentic loop: LLM decides which tools to call → we execute them →
 * we feed results back → LLM produces final answer.
 * 
 * Returns both the final ChatResponse and internal debug data for the /api/debug endpoint.
 */
export async function runAgent(
  userMessage: string,
  employeeId: string,
  includeDebug: boolean = false
): Promise<{ response: ChatResponse; debugData: Partial<DebugResponse> }> {
  const overallStart = Date.now();

  const toolsInvoked: ToolInvocation[] = [];
  const ragContext: RagChunk[] = [];
  const errors: string[] = [];
  const debugSteps: DebugStep[] = [];

  function addDebugStep(step: string, data: Record<string, unknown>, latencyMs?: number) {
    if (includeDebug) {
      debugSteps.push({
        step,
        data,
        latency_ms: latencyMs,
        timestamp: new Date().toISOString(),
      });
    }
  }

  logger.info({
    event: "agent_start",
    userMessage,
    employeeId,
    model: LLM_MODEL,
  });

  addDebugStep("agent_start", { userMessage, employeeId, model: LLM_MODEL });

  // Build message history for the LLM. We start fresh each request (no session memory).
  // In production, we'd persist and inject conversation history from a session store.
  const messages: LlmMessage[] = [
    { role: "system", content: buildSystemPrompt(employeeId) },
    { role: "user", content: userMessage },
  ];

  const systemPromptForDebug = buildSystemPrompt(employeeId);
  addDebugStep("system_prompt_built", { prompt_length: systemPromptForDebug.length });

  let iterationCount = 0;
  let finalAnswer = "";
  let tokenUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

  // ─── Agentic Loop ─────────────────────────────────────────────────────────
  while (iterationCount < MAX_ITERATIONS) {
    iterationCount++;
    const iterStart = Date.now();

    logger.info({ event: "llm_call_start", iteration: iterationCount });

    let finishReason = "stop";
    let assistantContent: string | null = null;
    let toolCalls: LlmToolCall[] = [];
    try {
      // LangChain handles Groq serialization; we keep the same custom loop orchestration.
      const aiMessage = await llmWithTools.invoke(toLangChainMessages(messages));

      const usage = aiMessage.usage_metadata;
      if (usage) {
        tokenUsage.prompt_tokens += usage.input_tokens ?? 0;
        tokenUsage.completion_tokens += usage.output_tokens ?? 0;
        tokenUsage.total_tokens += usage.total_tokens ?? 0;
      }

      const rawToolCalls = Array.isArray((aiMessage as AIMessage).tool_calls)
        ? ((aiMessage as AIMessage).tool_calls as Array<{ id?: string; name?: string; args?: unknown }>)
        : [];
      toolCalls = toLlmToolCalls(rawToolCalls);

      finishReason =
        typeof aiMessage.response_metadata?.finish_reason === "string"
          ? String(aiMessage.response_metadata.finish_reason)
          : toolCalls.length > 0
            ? "tool_calls"
            : "stop";

      const textContent =
        typeof aiMessage.content === "string" ? aiMessage.content : aiMessage.text;
      assistantContent =
        typeof textContent === "string" && textContent.trim().length > 0 ? textContent : null;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const fallbackToolCall = extractFailedGenerationToolCall(errMsg);

      if (errMsg.includes("tool_use_failed") && fallbackToolCall) {
        const fallbackToolCallId = `fallback_${iterationCount}_${Date.now()}`;

        logger.warn({
          event: "llm_tool_use_failed_recovered",
          iteration: iterationCount,
          tool: fallbackToolCall.toolName,
          args: fallbackToolCall.args,
        });

        messages.push({
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: fallbackToolCallId,
              type: "function",
              function: {
                name: fallbackToolCall.toolName,
                arguments: JSON.stringify(fallbackToolCall.args),
              },
            },
          ],
        });

        addDebugStep("llm_tool_use_failed_recovered", {
          iteration: iterationCount,
          tool: fallbackToolCall.toolName,
          args: fallbackToolCall.args,
        });

        const { output, latencyMs, error } = await executeTool(
          fallbackToolCall.toolName,
          fallbackToolCall.args,
          employeeId
        );

        toolsInvoked.push({
          tool: fallbackToolCall.toolName as ToolInvocation["tool"],
          input: fallbackToolCall.args,
          output: output as Record<string, unknown>,
          latency_ms: latencyMs,
          error,
        });

        if (fallbackToolCall.toolName === "rag_query" && output && typeof output === "object") {
          const ragOutput = output as { results?: RagChunk[] };
          if (ragOutput.results) {
            ragContext.push(...ragOutput.results);
          }
        }

        if (error) {
          errors.push(`Tool ${fallbackToolCall.toolName} failed: ${error}`);
        }

        messages.push({
          role: "tool",
          tool_call_id: fallbackToolCallId,
          name: fallbackToolCall.toolName,
          content: JSON.stringify(error ? { error } : output),
        });

        addDebugStep(`tool_result_${fallbackToolCall.toolName}`, {
          output: output ?? { error },
          latency_ms: latencyMs,
          error,
        }, latencyMs);

        continue;
      }

      logger.error({ event: "llm_call_failed", iteration: iterationCount, error: errMsg });
      errors.push(`LLM error on iteration ${iterationCount}: ${errMsg}`);
      finalAnswer = "I'm sorry, I encountered an error while processing your request. Please try again or contact IT directly at ext. 7777.";
      break;
    }

    const iterLatency = Date.now() - iterStart;

    logger.info({
      event: "llm_call_complete",
      iteration: iterationCount,
      finish_reason: finishReason,
      has_tool_calls: toolCalls.length > 0,
      latency_ms: iterLatency,
    });

    addDebugStep(`llm_response_iteration_${iterationCount}`, {
      finish_reason: finishReason,
      content_preview: assistantContent?.substring(0, 200) ?? null,
      tool_calls_count: toolCalls.length,
      latency_ms: iterLatency,
    }, iterLatency);

    // Append the assistant's response to the message history.
    // This is critical: the LLM needs to see its own prior tool call requests
    // before we feed it the tool results.
    messages.push({
      role: "assistant",
      content: assistantContent,
      tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
    });

    // ─── If LLM wants to call tools ────────────────────────────────────────
    if (toolCalls.length > 0) {

      // Execute all tool calls (potentially in parallel for speed, but sequential
      // here for clarity and to avoid race conditions on shared state like ticketCounter)
      for (const toolCall of toolCalls) {
        const toolName = toolCall.function.name;
        let parsedArgs: Record<string, unknown> = {};

        try {
          parsedArgs = JSON.parse(toolCall.function.arguments);
        } catch {
          logger.warn({ event: "tool_arg_parse_error", tool: toolName, raw: toolCall.function.arguments });
          parsedArgs = {};
        }

        logger.info({ event: "executing_tool", tool: toolName, args: parsedArgs, iteration: iterationCount });
        addDebugStep(`tool_call_${toolName}`, { args: parsedArgs, tool_call_id: toolCall.id });

        const { output, latencyMs, error } = await executeTool(toolName, parsedArgs, employeeId);

        // Record the invocation for the response payload
        toolsInvoked.push({
          tool: toolName as ToolInvocation["tool"],
          input: parsedArgs,
          output: output as Record<string, unknown>,
          latency_ms: latencyMs,
          error,
        });

        // If this was a RAG query, extract chunks for the rag_context field
        if (toolName === "rag_query" && output && typeof output === "object") {
          const ragOutput = output as { results?: RagChunk[] };
          if (ragOutput.results) {
            ragContext.push(...ragOutput.results);
          }
        }

        if (error) {
          errors.push(`Tool ${toolName} failed: ${error}`);
        }

        addDebugStep(`tool_result_${toolName}`, {
          output: output ?? { error },
          latency_ms: latencyMs,
          error,
        }, latencyMs);

        // Feed tool result back into the message history for the next LLM call.
        // The tool role message must have a matching tool_call_id.
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          name: toolName,
          content: JSON.stringify(error ? { error } : output),
        });
      }

      // Continue the loop — the LLM will now see the tool results and either
      // call more tools or produce a final text response.
      continue;
    }

    // ─── LLM produced a text response (final answer) ────────────────────────
    if (assistantContent) {
      finalAnswer = assistantContent;
      break;
    }

    // Unexpected: no content and no tool calls (shouldn't happen with proper prompting)
    logger.warn({ event: "unexpected_empty_response", iteration: iterationCount });
    errors.push("Unexpected empty response from LLM.");
    finalAnswer = "I was unable to process your request. Please try again.";
    break;
  }

  if (iterationCount >= MAX_ITERATIONS && !finalAnswer) {
    finalAnswer = "I reached the maximum number of reasoning steps without a complete answer. Please rephrase your question or contact IT directly at ext. 7777.";
    errors.push(`Max iterations (${MAX_ITERATIONS}) reached`);
  }

  const totalLatencyMs = Date.now() - overallStart;

  logger.info({
    event: "agent_complete",
    total_latency_ms: totalLatencyMs,
    tools_invoked_count: toolsInvoked.length,
    rag_chunks_retrieved: ragContext.length,
    errors_count: errors.length,
    iterations: iterationCount,
    token_usage: tokenUsage,
  });

  const response: ChatResponse = {
    answer: finalAnswer,
    tools_invoked: toolsInvoked,
    rag_context: ragContext,
    errors,
  };

  const debugData: Partial<DebugResponse> = {
    debug_trace: debugSteps,
    total_latency_ms: totalLatencyMs,
    prompt_sent_to_llm: includeDebug ? systemPromptForDebug : undefined,
    token_usage: tokenUsage,
  };

  return { response, debugData };
}
