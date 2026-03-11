# DECISIONS.md - DeskMate Technical Decisions

This document captures the main technical decisions reflected in the current codebase.

## Decision 1: Hybrid orchestration (custom loop + LangChain ChatGroq)

What we chose:
- Keep the agent loop custom in `orchestrator/src/agent/orchestrator.ts`.
- Use `@langchain/groq` only for model transport and tool-call binding.

Why:
- We keep explicit control of iteration limits, tool execution, fallback handling, and debug trace.
- LangChain removes low-level provider serialization boilerplate.

Trade-off:
- More orchestration code to maintain compared to framework-managed agents.
- Better debuggability and interview explainability.

## Decision 2: Hard iteration cap (`MAX_ITERATIONS = 5`)

What we chose:
- Stop reasoning loop after 5 LLM iterations.

Why:
- Prevents tool-call loops and runaway latency/cost.
- Forces deterministic completion path with fallback answer.

Trade-off:
- Very complex tasks may terminate early with "max steps" style response.

## Decision 3: Two-stage relevance guard for RAG

What we chose:
- Retrieval service logs scores below `0.25` as low-confidence (`rag-service/app/services/retrieval.py`).
- Orchestrator enforces stricter gating for model context: if top similarity `< 0.35`, return empty `results` from `rag_query` tool output.

Why:
- Preserve observability of raw retrieval quality.
- Reduce hallucination risk by preventing weak context from entering the final synthesis step.

Trade-off:
- Some borderline relevant chunks are intentionally discarded.

## Decision 4: Section-aware handbook chunking with simple word windows

What we chose:
- First split by section delimiters (`\n={10,}\n`).
- Then chunk each section with `CHUNK_SIZE_WORDS = 220`, `CHUNK_OVERLAP_WORDS = 37`, and skip chunks under 20 words.

Why:
- Keeps chunks topically coherent.
- Maintains enough local context for procedures/policies.
- Avoids tokenizer dependency and keeps ingestion simple.

Trade-off:
- Word-based chunking is approximate, not token-accurate.
- `chunk_index` resets per section, so IDs are not globally unique.

## Decision 5: Local embedding model + FAISS exact search

What we chose:
- Embeddings: `all-MiniLM-L6-v2` via `sentence-transformers`.
- Vector index: FAISS `IndexFlatIP` in memory.

Why:
- No external embedding API dependency.
- Fast enough and deterministic for small corpus.
- Simple operating model for demo/interview environment.

Trade-off:
- No built-in persistence for vectors.
- Model quality is good but below larger hosted embedding models for harder domain language.

## Decision 6: Full re-index ingestion strategy

What we chose:
- `POST /rag/ingest` resets vector store and re-ingests whole document.

Why:
- Simplifies consistency for single-document PoC.
- Easy to reason about and debug.

Trade-off:
- Not suitable for large or frequently updated corpora where incremental indexing is needed.

## Decision 7: Startup self-bootstrapping for RAG

What we chose:
- On `rag-service` startup, if index is empty, auto-ingest default `data/IT_Handbook.txt`.

Why:
- Zero manual ingestion step during local runs and demos.
- Service becomes usable immediately after boot.

Trade-off:
- Startup can be slower due to embedding generation.
- Behavior is tied to presence of expected handbook file path.

## Decision 8: Mock internal tools with in-memory state

What we chose:
- Implement tools as local async functions (`getEmployeeTickets`, `createSupportTicket`, `checkSoftwareEntitlement`).
- Use seeded mock datasets and mutable in-memory ticket counter.

Why:
- Demonstrates tool-calling behavior without requiring ServiceNow/Jira/AD integrations.
- Keeps deterministic demo scenarios for interview use.

Trade-off:
- Data resets on service restart.
- No real enterprise system guarantees (auth, SLAs, data consistency).

## Decision 9: Debug-first response strategy

What we chose:
- Build rich `/api/debug` payload with step trace, prompt, and token usage.
- Frontend hook currently calls `/api/debug` for every message.

Why:
- Maximum observability for agent decisions and tool sequence.
- Easier diagnosis of prompt/tool regressions.

Trade-off:
- Larger response payload and slightly higher latency than `/api/chat`.
- In production, chat path should normally call `/api/chat` and reserve debug for diagnostics.

## Decision 10: Structured JSON logs in both backend services

What we chose:
- Orchestrator: Winston JSON logs.
- RAG service: Python logging with JSON-formatted lines.

Why:
- Consistent machine-parsable logs.
- Easier correlation by event metadata and latency fields.

Trade-off:
- Less human-friendly than plain text without log viewer tooling.

## Decision 11: Graceful degradation over hard failure

What we chose:
- Tool execution errors are captured per tool invocation and returned in `errors`.
- RAG downtime surfaces clear service-unavailable errors.
- Agent attempts to return user-facing answer even when parts fail.

Why:
- Chat UX should not collapse on partial failures.
- Better operational transparency via structured error fields.

Trade-off:
- Error handling logic is more complex than fail-fast APIs.

## Decision 12: CORS openness in RAG service for local demo speed

What we chose:
- RAG CORS currently allows localhost origins and `*`.

Why:
- Removes frontend/backend friction during local and containerized development.

Trade-off:
- Not production-safe. Must be restricted in real deployments.
