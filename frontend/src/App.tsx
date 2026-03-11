import React, { useEffect, useRef, useState } from "react";
import { useChat } from "./hooks/useChat";
import MessageBubble from "./components/MessageBubble";
import AgentActivity from "./components/AgentActivity";
import DebugPanel from "./components/DebugPanel";

const SUGGESTED_QUERIES = [
  "My VPN keeps disconnecting when I switch to Wi-Fi. What does the handbook say?",
  "Can you check my open tickets and create a new High priority VPN ticket if I don't have one?",
  "Do I have access to Adobe Creative Cloud?",
  "What is the password reset policy? My account is locked.",
  "What software can I use for remote collaboration?",
];

const DEBUG_SIDEBAR_OPEN_WIDTH = 520;
const DEBUG_SIDEBAR_COLLAPSED_WIDTH = 36;

export default function App() {
  const [employeeId, setEmployeeId] = useState("E1001");
  const [inputText, setInputText] = useState("");
  const [showDebug, setShowDebug] = useState(false);
  const [isDebugSidebarCollapsed, setIsDebugSidebarCollapsed] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { messages, agentSteps, isLoading, lastDebugResponse, sendMessage, clearChat } = useChat(employeeId);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    if (!inputText.trim() || isLoading) return;
    sendMessage(inputText);
    setInputText("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleToggleDebugMode = () => {
    setShowDebug((prev) => {
      const next = !prev;
      if (next) setIsDebugSidebarCollapsed(false);
      return next;
    });
  };

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        fontFamily: "'Segoe UI', system-ui, sans-serif",
        backgroundColor: "#f8fafc",
      }}
    >
      <div
        style={{
          width: 260,
          backgroundColor: "#1a1a2e",
          color: "#e2e8f0",
          display: "flex",
          flexDirection: "column",
          padding: "20px 0",
          flexShrink: 0,
        }}
      >
        <div style={{ padding: "0 20px 20px", borderBottom: "1px solid #2d2d44" }}>
          <div style={{ fontSize: 22, fontWeight: 700, color: "#60a5fa" }}>DeskMate</div>
          <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>AI IT Help Desk</div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>Black Box Network Services</div>
        </div>

        <div style={{ padding: "16px 20px", borderBottom: "1px solid #2d2d44" }}>
          <label
            style={{
              fontSize: 11,
              color: "#94a3b8",
              display: "block",
              marginBottom: 6,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            Employee ID
          </label>
          <select
            value={employeeId}
            onChange={(e) => {
              setEmployeeId(e.target.value);
              clearChat();
            }}
            style={{
              width: "100%",
              padding: "6px 10px",
              borderRadius: 6,
              border: "1px solid #374151",
              backgroundColor: "#0f0f1a",
              color: "#e2e8f0",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            <option value="E1001">E1001 (Demo User)</option>
            <option value="E1002">E1002 (Demo User 2)</option>
            <option value="E9999">E9999 (New Employee)</option>
          </select>
        </div>

        <div style={{ padding: "16px 20px", flex: 1, overflowY: "auto" }}>
          <div
            style={{
              fontSize: 11,
              color: "#94a3b8",
              marginBottom: 10,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}
          >
            Try asking...
          </div>
          {SUGGESTED_QUERIES.map((q, i) => (
            <button
              key={i}
              onClick={() => {
                setInputText(q);
              }}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "8px 10px",
                marginBottom: 6,
                backgroundColor: "#2d2d44",
                color: "#cbd5e1",
                border: "none",
                borderRadius: 6,
                fontSize: 12,
                cursor: "pointer",
                lineHeight: 1.4,
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#374151")}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#2d2d44")}
            >
              {q}
            </button>
          ))}
        </div>

        <div style={{ padding: "16px 20px", borderTop: "1px solid #2d2d44" }}>
          <button
            onClick={handleToggleDebugMode}
            style={{
              width: "100%",
              padding: "8px",
              backgroundColor: showDebug ? "#1d4ed8" : "#2d2d44",
              color: "#e2e8f0",
              border: "none",
              borderRadius: 6,
              fontSize: 12,
              cursor: "pointer",
              marginBottom: 8,
            }}
          >
            {showDebug ? "Debug ON" : "Debug OFF"}
          </button>
          <button
            onClick={clearChat}
            style={{
              width: "100%",
              padding: "8px",
              backgroundColor: "#2d2d44",
              color: "#94a3b8",
              border: "none",
              borderRadius: 6,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            Clear Chat
          </button>
        </div>
      </div>

      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", overflow: "hidden" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minHeight: 0, minWidth: 0 }}>
          <div
            style={{
              padding: "14px 20px",
              backgroundColor: "#ffffff",
              borderBottom: "1px solid #e5e7eb",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <span style={{ fontWeight: 600, fontSize: 16, color: "#1f2937" }}>IT Help Desk Chat</span>
              <span
                style={{
                  marginLeft: 12,
                  fontSize: 11,
                  backgroundColor: "#dcfce7",
                  color: "#16a34a",
                  padding: "2px 8px",
                  borderRadius: 12,
                  fontWeight: 600,
                }}
              >
                Online
              </span>
            </div>
            <div style={{ fontSize: 13, color: "#6b7280" }}>
              Powered by LLaMA 3.3 70B via Groq - Employee: <strong>{employeeId}</strong>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              overflowY: "auto",
              minHeight: 0,
              padding: "20px 24px",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))}

            {(isLoading || (messages[messages.length - 1]?.response?.tools_invoked?.length ?? 0) > 0) && (
              <AgentActivity
                steps={agentSteps}
                isLoading={isLoading}
                toolsInvoked={isLoading ? undefined : messages[messages.length - 1]?.response?.tools_invoked}
              />
            )}

            <div ref={messagesEndRef} />
          </div>

          <div
            style={{
              padding: "16px 20px",
              backgroundColor: "#ffffff",
              borderTop: "1px solid #e5e7eb",
            }}
          >
            <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about VPN, passwords, software access, tickets... (Enter to send, Shift+Enter for new line)"
                disabled={isLoading}
                rows={2}
                style={{
                  flex: 1,
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: "1px solid #d1d5db",
                  fontSize: 14,
                  resize: "none",
                  fontFamily: "inherit",
                  outline: "none",
                  backgroundColor: isLoading ? "#f9fafb" : "#ffffff",
                  color: "#1f2937",
                }}
              />
              <button
                onClick={handleSend}
                disabled={isLoading || !inputText.trim()}
                style={{
                  padding: "10px 22px",
                  backgroundColor: isLoading || !inputText.trim() ? "#9ca3af" : "#0078d4",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: 10,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: isLoading || !inputText.trim() ? "not-allowed" : "pointer",
                  height: 42,
                  whiteSpace: "nowrap",
                }}
              >
                {isLoading ? "Sending..." : "Send ->"}
              </button>
            </div>
            <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 6 }}>
              Enter to send - Shift+Enter for new line - Debug mode: {showDebug ? "ON" : "OFF"}
            </div>
          </div>
        </div>

        {showDebug && (
          <div
            style={{
              position: "relative",
              width: isDebugSidebarCollapsed ? DEBUG_SIDEBAR_COLLAPSED_WIDTH : DEBUG_SIDEBAR_OPEN_WIDTH,
              minWidth: isDebugSidebarCollapsed ? DEBUG_SIDEBAR_COLLAPSED_WIDTH : 340,
              maxWidth: isDebugSidebarCollapsed ? DEBUG_SIDEBAR_COLLAPSED_WIDTH : 680,
              transition: "width 180ms ease, min-width 180ms ease",
              borderLeft: "1px solid #e5e7eb",
              backgroundColor: "#ffffff",
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
              flexShrink: 0,
            }}
          >
            <button
              onClick={() => setIsDebugSidebarCollapsed((v) => !v)}
              style={{
                position: "absolute",
                left: -16,
                top: 16,
                width: 16,
                height: 56,
                border: "1px solid #e5e7eb",
                borderRight: "none",
                borderRadius: "8px 0 0 8px",
                backgroundColor: "#ffffff",
                color: "#475569",
                cursor: "pointer",
                zIndex: 2,
                fontWeight: 700,
                fontSize: 12,
              }}
              title={isDebugSidebarCollapsed ? "Expand debug sidebar" : "Collapse debug sidebar"}
            >
              {isDebugSidebarCollapsed ? "<" : ">"}
            </button>

            {isDebugSidebarCollapsed ? (
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#64748b",
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  writingMode: "vertical-rl",
                  transform: "rotate(180deg)",
                  userSelect: "none",
                }}
              >
                DEBUG
              </div>
            ) : (
              <DebugPanel debugResponse={lastDebugResponse} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
