// src/index.ts
// Express application entry point for the DeskMate TypeScript Orchestration Service.

import express from "express";
import cors from "cors";
import "dotenv/config";
import { logger } from "./utils/logger";
import chatRouter from "./routes/chat";

const app = express();
const PORT = parseInt(process.env.PORT || "4000", 10);

// Middleware
app.use(cors({
  origin: [
    "http://localhost:3000",  // React dev server
    "http://localhost:4000",  // Self (for health checks)
    ...(process.env.ALLOWED_ORIGINS?.split(",") ?? []),
  ],
  credentials: true,
}));

app.use(express.json({ limit: "1mb" }));

// Request logging middleware
app.use((req, _res, next) => {
  logger.info({
    event: "http_request",
    method: req.method,
    path: req.path,
    ip: req.ip,
  });
  next();
});

// Routes
app.use("/api", chatRouter);

// Health check
app.get("/health", (_req, res) => {
  res.json({
    service: "DeskMate Orchestration Service",
    status: "healthy",
    model: process.env.LLM_MODEL || "llama-3.3-70b-versatile",
    rag_service_url: process.env.RAG_SERVICE_URL || "http://localhost:8000",
    version: "1.0.0",
  });
});

// Root
app.get("/", (_req, res) => {
  res.json({
    service: "DeskMate Orchestration Service",
    endpoints: [
      "POST /api/chat — Main chat endpoint",
      "POST /api/debug — Verbose debug trace",
      "GET /health — Health check",
    ],
  });
});

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: "Not Found", message: "Endpoint not found." });
});

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({ event: "unhandled_error", error: err.message, stack: err.stack });
  res.status(500).json({
    error: "Internal Server Error",
    message: "An unexpected error occurred.",
  });
});

app.listen(PORT, () => {
  logger.info({
    event: "server_started",
    port: PORT,
    model: process.env.LLM_MODEL || "llama-3.3-70b-versatile",
    rag_url: process.env.RAG_SERVICE_URL || "http://localhost:8000",
    environment: process.env.NODE_ENV || "development",
  });
});

export default app;
