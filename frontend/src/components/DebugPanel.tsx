import React, { useState } from "react";
import { DebugResponse } from "../types";

interface DebugPanelProps {
  debugResponse: DebugResponse | null;
}

type DebugTab = "tools" | "rag" | "trace" | "prompt";

const DebugPanel: React.FC<DebugPanelProps> = ({ debugResponse }) => {
  const [activeTab, setActiveTab] = useState<DebugTab>("tools");
  const [isNavCollapsed, setIsNavCollapsed] = useState(false);

  const toolsCount = debugResponse?.tools_invoked.length ?? 0;
  const ragCount = debugResponse?.rag_context.length ?? 0;
  const traceCount = debugResponse?.debug_trace?.length ?? 0;

  const tabs: Array<{ key: DebugTab; label: string; short: string }> = [
    { key: "tools", label: `Tools (${toolsCount})`, short: "T" },
    { key: "rag", label: `RAG Context (${ragCount})`, short: "R" },
    { key: "trace", label: `Trace (${traceCount})`, short: "X" },
    { key: "prompt", label: "Prompt", short: "P" },
  ];

  const navItemStyle = (tab: DebugTab): React.CSSProperties => ({
    width: "100%",
    textAlign: isNavCollapsed ? "center" : "left",
    border: "1px solid transparent",
    borderRadius: 6,
    background: activeTab === tab ? "#dbeafe" : "transparent",
    color: activeTab === tab ? "#1d4ed8" : "#374151",
    fontWeight: activeTab === tab ? 600 : 500,
    fontSize: 12,
    padding: isNavCollapsed ? "8px 6px" : "8px 10px",
    cursor: "pointer",
    marginBottom: 6,
  });

  const codeStyle: React.CSSProperties = {
    backgroundColor: "#1e1e2e",
    color: "#cdd6f4",
    padding: 12,
    borderRadius: 6,
    fontSize: 11,
    fontFamily: "monospace",
    overflowX: "auto",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  };

  return (
    <div
      style={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          padding: "12px 14px",
          borderBottom: "1px solid #e5e7eb",
          backgroundColor: "#f8fafc",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 700, color: "#1f2937" }}>Debug Trace</span>
        <div style={{ fontSize: 12, color: "#6b7280", display: "flex", gap: 10 }}>
          <span>Total: {debugResponse?.total_latency_ms ?? "-"}ms</span>
          <span>Tokens: {debugResponse?.token_usage?.total_tokens ?? "-"}</span>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: "flex", gap: 10, padding: 10 }}>
        <div
          style={{
            width: isNavCollapsed ? 52 : 210,
            transition: "width 160ms ease",
            border: "1px solid #e5e7eb",
            borderRadius: 8,
            backgroundColor: "#f8fafc",
            display: "flex",
            flexDirection: "column",
            flexShrink: 0,
            overflow: "hidden",
          }}
        >
          <button
            onClick={() => setIsNavCollapsed((v) => !v)}
            style={{
              border: "none",
              borderBottom: "1px solid #e5e7eb",
              background: "#f1f5f9",
              color: "#334155",
              padding: isNavCollapsed ? "8px 0" : "8px 10px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              textAlign: isNavCollapsed ? "center" : "left",
            }}
            title={isNavCollapsed ? "Expand debug sections" : "Collapse debug sections"}
          >
            {isNavCollapsed ? ">" : "<"}
            {!isNavCollapsed && " Sections"}
          </button>

          <div style={{ padding: 8, overflowY: "auto" }}>
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                style={navItemStyle(tab.key)}
                title={tab.label}
              >
                {isNavCollapsed ? tab.short : tab.label}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            border: "1px solid #e5e7eb",
            borderRadius: 8,
            padding: 12,
            backgroundColor: "#ffffff",
          }}
        >
          {!debugResponse && (
            <div style={{ color: "#6b7280", fontSize: 13 }}>
              No debug trace yet. Send a message while debug mode is ON.
            </div>
          )}

          {debugResponse && activeTab === "tools" && (
            <div>
              {debugResponse.tools_invoked.length === 0 ? (
                <p style={{ color: "#6b7280", fontSize: 13 }}>No tools were invoked for this request.</p>
              ) : (
                debugResponse.tools_invoked.map((tool, i) => (
                  <div key={i} style={{ marginBottom: 12 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4, color: "#1f2937" }}>
                      {i + 1}. {tool.tool}
                      {tool.error && (
                        <span style={{ color: "#dc2626", marginLeft: 8, fontWeight: 400 }}>Error</span>
                      )}
                      <span style={{ color: "#9ca3af", fontWeight: 400, marginLeft: 8, fontSize: 12 }}>
                        {tool.latency_ms}ms
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 4 }}>Input:</div>
                    <pre style={codeStyle}>{JSON.stringify(tool.input, null, 2)}</pre>
                    <div style={{ fontSize: 12, color: "#6b7280", margin: "6px 0 4px" }}>Output:</div>
                    <pre style={codeStyle}>
                      {tool.error ? `ERROR: ${tool.error}` : JSON.stringify(tool.output, null, 2)}
                    </pre>
                  </div>
                ))
              )}
              {debugResponse.errors.length > 0 && (
                <div>
                  <div style={{ fontWeight: 600, color: "#dc2626", marginTop: 12, marginBottom: 6 }}>Errors:</div>
                  {debugResponse.errors.map((e, i) => (
                    <div key={i} style={{ color: "#dc2626", fontSize: 13, padding: "4px 0" }}>
                      - {e}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {debugResponse && activeTab === "rag" && (
            <div>
              {debugResponse.rag_context.length === 0 ? (
                <p style={{ color: "#6b7280", fontSize: 13 }}>
                  No RAG context was retrieved (either no rag_query was called, or no results were returned).
                </p>
              ) : (
                debugResponse.rag_context.map((chunk, i) => (
                  <div key={i} style={{ marginBottom: 14, borderBottom: "1px dashed #e5e7eb", paddingBottom: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                      <span style={{ fontWeight: 600, fontSize: 12, color: "#374151" }}>
                        Chunk #{chunk.chunk_index} - {chunk.source}
                      </span>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color:
                            chunk.similarity > 0.5
                              ? "#10b981"
                              : chunk.similarity > 0.3
                                ? "#f59e0b"
                                : "#ef4444",
                        }}
                      >
                        Similarity: {(chunk.similarity * 100).toFixed(1)}%
                      </span>
                    </div>
                    <pre style={{ ...codeStyle, fontSize: 12 }}>{chunk.chunk}</pre>
                  </div>
                ))
              )}
            </div>
          )}

          {debugResponse && activeTab === "trace" && (
            <div>
              {(debugResponse.debug_trace ?? []).map((step, i) => (
                <div key={i} style={{ marginBottom: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 12, color: "#374151", marginBottom: 4 }}>
                    {i + 1}. {step.step}
                    {step.latency_ms !== undefined && (
                      <span style={{ fontWeight: 400, color: "#9ca3af", marginLeft: 8 }}>{step.latency_ms}ms</span>
                    )}
                    <span style={{ fontWeight: 400, color: "#9ca3af", marginLeft: 8 }}>{step.timestamp}</span>
                  </div>
                  <pre style={codeStyle}>{JSON.stringify(step.data, null, 2)}</pre>
                </div>
              ))}
            </div>
          )}

          {debugResponse && activeTab === "prompt" && (
            <div>
              <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 6 }}>System prompt sent to LLM:</div>
              <pre style={codeStyle}>{debugResponse.prompt_sent_to_llm ?? "Prompt not captured in this response."}</pre>
              {debugResponse.token_usage && (
                <div style={{ marginTop: 12, fontSize: 13, color: "#374151" }}>
                  <strong>Token Usage:</strong> Prompt: {debugResponse.token_usage.prompt_tokens} |
                  Completion: {debugResponse.token_usage.completion_tokens} |
                  Total: {debugResponse.token_usage.total_tokens}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DebugPanel;
