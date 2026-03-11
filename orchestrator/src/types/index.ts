// src/types/index.ts
// Centralised type definitions for DeskMate.
// Strong typing everywhere: "any" is used only where truly unavoidable (LLM raw output before parsing).

// ─── RAG Service Types ───────────────────────────────────────────────────────

export interface RagChunk {
  chunk: string;
  source: string;
  similarity: number;
  chunk_index: number;
}

export interface RagQueryResponse {
  results: RagChunk[];
  query: string;
  time_taken_seconds: number;
  chunks_searched: number;
}

// ─── Tool Types ──────────────────────────────────────────────────────────────

export interface Ticket {
  ticketId: string;
  subject: string;
  status: "Open" | "Resolved" | "In Progress" | "Pending";
  priority: "Low" | "Medium" | "High" | "Critical";
  createdAt: string;
}

export interface GetEmployeeTicketsResult {
  tickets: Ticket[];
  employeeId: string;
}

export interface CreateTicketInput {
  employeeId: string;
  subject: string;
  description: string;
  priority: "Low" | "Medium" | "High" | "Critical";
}

export interface CreateTicketResult {
  success: boolean;
  ticketId: string;
  message: string;
  assignedTo: string;
}

export interface SoftwareEntitlementResult {
  employeeId: string;
  software: string;
  entitled: boolean;
  approvalRequired: boolean;
  approvalTier?: string;
  notes?: string;
}

export type ToolName =
  | "rag_query"
  | "getEmployeeTickets"
  | "createSupportTicket"
  | "checkSoftwareEntitlement";

export interface ToolInvocation {
  tool: ToolName;
  input: Record<string, unknown>;
  output: Record<string, unknown> | unknown[] | null;
  latency_ms: number;
  error?: string;
}

// ─── Agent / Chat Types ──────────────────────────────────────────────────────

export interface ChatRequest {
  message: string;
  employeeId?: string;
}

export interface ChatResponse {
  answer: string;
  tools_invoked: ToolInvocation[];
  rag_context: RagChunk[];
  errors: string[];
}

export interface DebugStep {
  step: string;
  data: Record<string, unknown>;
  latency_ms?: number;
  timestamp: string;
}

export interface DebugResponse extends ChatResponse {
  debug_trace: DebugStep[];
  total_latency_ms: number;
  prompt_sent_to_llm?: string;
  token_usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

// ─── LLM Tool Definitions (for Groq function calling) ────────────────────────

export interface LlmToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, { type: string; description: string; enum?: string[] }>;
      required: string[];
    };
  };
}

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: LlmToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface LlmToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string; // JSON string
  };
}
