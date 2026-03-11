// src/hooks/useChat.ts
// Custom React hook encapsulating all chat API logic.
// Separates API concerns from UI rendering — the component only calls sendMessage().

import { useState, useCallback } from "react";
import { Message, ChatResponse, DebugResponse } from "../types";

const ORCHESTRATOR_URL = process.env.REACT_APP_ORCHESTRATOR_URL || "http://localhost:4000";

// Tool name to human-readable activity label (for the agent activity display)
const TOOL_ACTIVITY_LABELS: Record<string, string> = {
  rag_query: "🔍 Searching IT Handbook...",
  getEmployeeTickets: "🎫 Looking up your tickets...",
  createSupportTicket: "✏️ Creating support ticket...",
  checkSoftwareEntitlement: "💻 Checking software entitlement...",
};

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useChat(employeeId: string) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: generateId(),
      role: "assistant",
      content: `Hello! I'm **DeskMate**, your AI IT Help Desk Assistant. I can help you with:\n\n- 🔧 VPN and connectivity issues\n- 🔑 Password resets and account access\n- 💻 Software requests and entitlements\n- 🎫 Creating and checking support tickets\n- 📋 IT policy questions\n\nHow can I help you today? (Employee ID: **${employeeId}**)`,
      timestamp: new Date(),
    },
  ]);

  const [agentSteps, setAgentSteps] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [lastDebugResponse, setLastDebugResponse] = useState<DebugResponse | null>(null);

  const sendMessage = useCallback(
    async (userText: string) => {
      if (isLoading || !userText.trim()) return;

      const userMessageId = generateId();
      const assistantMessageId = generateId();

      // Append user message immediately
      setMessages((prev) => [
        ...prev,
        {
          id: userMessageId,
          role: "user",
          content: userText.trim(),
          timestamp: new Date(),
        },
        // Placeholder assistant message while loading
        {
          id: assistantMessageId,
          role: "assistant",
          content: "",
          timestamp: new Date(),
          isLoading: true,
        },
      ]);

      setIsLoading(true);
      setAgentSteps(["🤔 Thinking..."]);

      try {
        // We call /api/debug to get the full trace for the debug panel.
        // The chat response fields are identical — we just get more data.
        const response = await fetch(`${ORCHESTRATOR_URL}/api/debug`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: userText.trim(), employeeId }),
        });

        if (!response.ok) {
          throw new Error(`Server error: ${response.status} ${response.statusText}`);
        }

        const data: DebugResponse = await response.json();

        // Extract tool activity steps from the response for the agent activity panel
        const steps = data.tools_invoked.map(
          (t) => TOOL_ACTIVITY_LABELS[t.tool] ?? `⚙️ Calling ${t.tool}...`
        );

        setAgentSteps(steps.length > 0 ? steps : ["✅ Answer ready"]);
        setLastDebugResponse(data);

        // Replace the loading placeholder with the actual response
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? {
                  ...msg,
                  content: data.answer,
                  isLoading: false,
                  response: data as ChatResponse,
                }
              : msg
          )
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : "Unknown error";
        setAgentSteps(["❌ Error occurred"]);

        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? {
                  ...msg,
                  role: "error",
                  content: `⚠️ Error: ${errMsg}. Please try again or contact IT at ext. 7777.`,
                  isLoading: false,
                }
              : msg
          )
        );
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, employeeId]
  );

  const clearChat = useCallback(() => {
    setMessages([
      {
        id: generateId(),
        role: "assistant",
        content: `Chat cleared. How can I help you with an IT issue today? (Employee ID: **${employeeId}**)`,
        timestamp: new Date(),
      },
    ]);
    setAgentSteps([]);
    setLastDebugResponse(null);
  }, [employeeId]);

  return { messages, agentSteps, isLoading, lastDebugResponse, sendMessage, clearChat };
}
