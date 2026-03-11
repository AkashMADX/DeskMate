// src/utils/logger.ts
// DECISION: Winston for structured JSON logging over console.log.
//
// Why Winston?
//   - Outputs structured JSON natively (vs manual JSON.stringify in console.log)
//   - Supports log levels (debug, info, warn, error) — we can change verbosity via env var
//   - In production, the same Winston config would pipe to Azure Monitor via a transport
//   - Each log line is parseable by log aggregators (ELK, Datadog, Azure Log Analytics)
//
// Log format: each line is a complete JSON object — easy to grep, query, and alert on.

import winston from "winston";

const logFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.json()
);

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  format: logFormat,
  defaultMeta: { service: "orchestrator" },
  transports: [
    new winston.transports.Console({
      format: logFormat,
    }),
  ],
});

// Helper to create a child logger with a request ID for tracing a full request lifecycle.
// In production, the requestId would come from an X-Request-ID header or Azure correlation ID.
export function createRequestLogger(requestId: string) {
  return logger.child({ requestId });
}
