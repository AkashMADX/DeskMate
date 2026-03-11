// src/components/MessageBubble.tsx
// Renders a single chat message — user or assistant.
// Simple markdown-lite rendering for bold text and newlines.

import React from "react";
import { Message } from "../types";

interface MessageBubbleProps {
  message: Message;
}

function renderMarkdownLite(text: string): React.ReactNode {
  // Very lightweight inline markdown: **bold** and newlines → <br/>
  const parts = text.split(/(\*\*[^*]+\*\*|\n)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part === "\n") {
      return <br key={i} />;
    }
    // Handle "- " list items
    if (part.startsWith("- ")) {
      return <span key={i} style={{ display: "block", paddingLeft: 12 }}>• {part.slice(2)}</span>;
    }
    return <span key={i}>{part}</span>;
  });
}

const MessageBubble: React.FC<MessageBubbleProps> = ({ message }) => {
  const isUser = message.role === "user";
  const isError = message.role === "error";

  const bubbleStyle: React.CSSProperties = {
    maxWidth: "75%",
    padding: "12px 16px",
    borderRadius: isUser ? "18px 18px 4px 18px" : "18px 18px 18px 4px",
    backgroundColor: isUser ? "#0078d4" : isError ? "#fef2f2" : "#f0f4f8",
    color: isUser ? "#ffffff" : isError ? "#dc2626" : "#1a1a2e",
    alignSelf: isUser ? "flex-end" : "flex-start",
    border: isError ? "1px solid #fecaca" : "none",
    fontSize: 14,
    lineHeight: 1.6,
    wordBreak: "break-word",
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: isUser ? "flex-end" : "flex-start",
        marginBottom: 12,
      }}
    >
      <div style={{ fontSize: 11, color: "#888", marginBottom: 3, paddingLeft: 4, paddingRight: 4 }}>
        {isUser ? "You" : isError ? "System" : "DeskMate"}
        {" · "}
        {message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      </div>

      <div style={bubbleStyle}>
        {message.isLoading ? (
          <span style={{ color: "#666" }}>
            <span style={{ animation: "pulse 1s infinite" }}>⟳</span> Thinking...
          </span>
        ) : (
          renderMarkdownLite(message.content)
        )}
      </div>
    </div>
  );
};

export default MessageBubble;
