// src/components/AgentActivity.tsx
// Displays what the agent is doing / has done in the current request.
// Shows tool invocations with their status and timing.

import React from "react";
import { ToolInvocation } from "../types";

interface AgentActivityProps {
  steps: string[];
  isLoading: boolean;
  toolsInvoked?: ToolInvocation[];
}

const TOOL_ICONS: Record<string, string> = {
  rag_query: "🔍",
  getEmployeeTickets: "🎫",
  createSupportTicket: "✏️",
  checkSoftwareEntitlement: "💻",
};

const AgentActivity: React.FC<AgentActivityProps> = ({ steps, isLoading, toolsInvoked }) => {
  if (!isLoading && (!toolsInvoked || toolsInvoked.length === 0) && steps.length === 0) {
    return null;
  }

  return (
    <div
      style={{
        backgroundColor: "#fafafa",
        border: "1px solid #e5e7eb",
        borderRadius: 8,
        padding: "10px 14px",
        marginBottom: 12,
        fontSize: 13,
      }}
    >
      <div style={{ fontWeight: 600, color: "#374151", marginBottom: 8, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.05em" }}>
        Agent Activity
      </div>

      {isLoading && steps.map((step, i) => (
        <div key={i} style={{ color: "#6b7280", padding: "3px 0", display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ animation: "spin 1s linear infinite", display: "inline-block" }}>⟳</span>
          {step}
        </div>
      ))}

      {!isLoading && toolsInvoked && toolsInvoked.length > 0 && (
        <div>
          {toolsInvoked.map((tool, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                padding: "4px 0",
                borderBottom: i < toolsInvoked.length - 1 ? "1px dashed #e5e7eb" : "none",
              }}
            >
              <span>{TOOL_ICONS[tool.tool] ?? "⚙️"}</span>
              <div style={{ flex: 1 }}>
                <span style={{ fontWeight: 600, color: "#1f2937" }}>{tool.tool}</span>
                <span style={{ color: "#9ca3af", marginLeft: 8, fontSize: 11 }}>
                  {tool.latency_ms}ms
                </span>
                {tool.error && (
                  <div style={{ color: "#dc2626", fontSize: 12, marginTop: 2 }}>
                    ⚠️ {tool.error}
                  </div>
                )}
              </div>
              <span style={{ color: tool.error ? "#dc2626" : "#10b981", fontSize: 12 }}>
                {tool.error ? "✗ Failed" : "✓ Done"}
              </span>
            </div>
          ))}
        </div>
      )}

      {!isLoading && (!toolsInvoked || toolsInvoked.length === 0) && (
        <div style={{ color: "#6b7280" }}>✅ Answered from LLM knowledge (no tools needed)</div>
      )}
    </div>
  );
};

export default AgentActivity;
