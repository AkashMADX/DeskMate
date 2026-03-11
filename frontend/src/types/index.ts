// src/types/index.ts

export interface RagChunk {
  chunk: string;
  source: string;
  similarity: number;
  chunk_index: number;
}

export interface ToolInvocation {
  tool: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  latency_ms: number;
  error?: string;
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

export interface Message {
  id: string;
  role: "user" | "assistant" | "error";
  content: string;
  timestamp: Date;
  response?: ChatResponse;
  isLoading?: boolean;
}

export type AgentActivityStatus =
  | { active: false }
  | { active: true; steps: string[] };
