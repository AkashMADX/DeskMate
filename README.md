# DeskMate - AI IT Help Desk Assistant

DeskMate is a 3-service demo system for IT help desk workflows:
- `frontend` (React + TypeScript)
- `orchestrator` (Node.js + Express + LangChain ChatGroq)
- `rag-service` (FastAPI + sentence-transformers + FAISS)

This README reflects the code currently in this repository.

## 1) Architecture

### Runtime services

| Service | Tech | Port | Purpose |
|---|---|---:|---|
| Frontend | React (CRA) | 3000 (dev) / 3000->80 (docker) | Chat UI + agent/debug visualization |
| Orchestrator | Express + TypeScript | 4000 | Agent loop, tool execution, LLM calls |
| RAG Service | FastAPI + FAISS | 8000 | Ingestion + semantic retrieval over IT handbook |

### Request flow

1. User sends a message from frontend.
2. Frontend calls `POST /api/debug` on orchestrator.
3. `runAgent(...)` builds system prompt and calls Groq model with tool definitions.
4. If model asks for tools, orchestrator executes:
- `rag_query` -> calls `rag-service /rag/query`
- `getEmployeeTickets`
- `createSupportTicket`
- `checkSoftwareEntitlement`
5. Tool results are appended to message history and sent back to model.
6. Loop stops when model returns plain text or max iterations (5) is reached.
7. Frontend renders final answer, tool activity, and debug trace data.

## 2) Actual Code Behavior (Important)

- Frontend always calls `/api/debug` (even when Debug UI is toggled off). The toggle only shows/hides the debug sidebar.
- RAG auto-ingests `data/IT_Handbook.txt` at service startup if index is empty.
- RAG retrieval service logs low-confidence chunks below `0.25`, but still returns them.
- Orchestrator applies stricter relevance filtering for `rag_query`: if top similarity `< 0.35`, it returns an empty `results` array to the model.
- Ticket and entitlement tools are mock in-memory data structures in `orchestrator/src/tools/internalTools.ts`.
- No multi-turn persistence: each request starts with a fresh prompt + single user message.

## 3) Repository Map

```text
deskmate/
  README.md
  DECISIONS.md
  docker-compose.yml
  data/IT_Handbook.txt

  frontend/
    src/App.tsx
    src/hooks/useChat.ts
    src/components/{MessageBubble,AgentActivity,DebugPanel}.tsx
    src/types/index.ts

  orchestrator/
    src/index.ts
    src/routes/chat.ts
    src/agent/{orchestrator,ragClient,toolDefinitions}.ts
    src/tools/internalTools.ts
    src/types/index.ts
    src/utils/logger.ts

  rag-service/
    app/main.py
    app/config.py
    app/models/schemas.py
    app/routers/rag.py
    app/services/{ingestion,embeddings,vector_store,retrieval}.py
```

## 4) Function-Level Logic Summary

### Orchestrator (`orchestrator/src`)

- `index.ts`
- Sets CORS and JSON middleware.
- Registers `/api` routes and `/health` endpoint.
- Adds structured request logging and global error handling.

- `routes/chat.ts`
- `POST /api/chat`: runs agent, returns chat response.
- `POST /api/debug`: runs agent with debug enabled, returns trace + prompt + token usage.
- Validates `message` and defaults `employeeId` to `UNKNOWN`.

- `agent/orchestrator.ts`
- `buildSystemPrompt(employeeId)`: dynamic policy/tool instruction prompt.
- `executeTool(toolName, args, employeeId)`: centralized tool dispatcher and validation.
- `extractFailedGenerationToolCall(errorMessage)`: recovery parser for Groq `tool_use_failed` style payloads.
- `toLangChainMessages(...)`: maps internal message schema to LangChain message classes.
- `toLlmToolCalls(...)`: maps LangChain tool calls to internal schema.
- `runAgent(userMessage, employeeId, includeDebug)`: main loop, max 5 iterations, accumulates `tools_invoked`, `rag_context`, `errors`, and debug trace.

- `agent/ragClient.ts`
- `queryRag(query, topK)`: POSTs to `/rag/query` with timeout, maps response.
- `checkRagHealth()`: quick health probe.

- `agent/toolDefinitions.ts`
- Defines LLM function schemas for `rag_query`, `getEmployeeTickets`, `createSupportTicket`, `checkSoftwareEntitlement`.

- `tools/internalTools.ts`
- `getEmployeeTickets(employeeId)`: returns mock ticket list.
- `createSupportTicket(input)`: validates fields, creates in-memory ticket ID (`INC-xxxx`), assigns tier by priority.
- `checkSoftwareEntitlement(employeeId, softwareName)`: entitlement/approval logic with case-insensitive lookup.

### RAG Service (`rag-service/app`)

- `main.py`
- Creates FastAPI app, CORS, `/rag` router.
- Startup event auto-ingests handbook when vector store is empty.

- `config.py`
- `resolve_ingest_path(file_path)`: resolves relative paths against repo root.

- `routers/rag.py`
- `POST /rag/ingest`: full re-ingest pipeline.
- `POST /rag/query`: semantic retrieval.
- `GET /rag/health`: index/model status.

- `services/ingestion.py`
- `split_into_sections(text)`: split on `==========` dividers.
- `chunk_text(text, source_section)`: word-window chunking (`220` words, overlap `37`, minimum chunk `20` words).
- `ingest_file(file_path)`: read -> section split -> chunk -> embed batch -> reset/add FAISS index.

- `services/embeddings.py`
- `get_model()`: lazy singleton load for `all-MiniLM-L6-v2`.
- `embed_texts(texts)` / `embed_query(query)`: normalized embeddings for cosine search via dot product.

- `services/vector_store.py`
- `VectorStoreService`: in-memory FAISS `IndexFlatIP` + parallel chunk metadata list.
- Methods: `add_embeddings`, `search`, `reset`, `get_chunk_count`, `get_stats`.

- `services/retrieval.py`
- `retrieve(query, top_k)`: query embedding + FAISS search + result shaping.
- Logs warnings for similarities below `0.25`.

### Frontend (`frontend/src`)

- `App.tsx`
- Main layout, employee selector, suggested prompts, debug sidebar toggle.

- `hooks/useChat.ts`
- `sendMessage(userText)`: appends placeholder message, calls orchestrator `/api/debug`, updates final answer and tool steps.
- `clearChat()`: resets conversation for current employee.

- `components/MessageBubble.tsx`
- Renders user/assistant/error messages with lightweight markdown handling (`**bold**`, newline, `-` list items).

- `components/AgentActivity.tsx`
- Shows running/completed tool activity and per-tool status.

- `components/DebugPanel.tsx`
- Tabs for tools, rag context, trace, and prompt/token usage.

## 5) Setup (Manual)

### Prerequisites

- Node.js 18+
- Python 3.11+ (3.13 supported by conditional requirements)
- A Groq API key

### Step A: Start RAG service

```bash
cd rag-service
python -m venv venv
# Windows: venv\Scripts\activate
# macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### Step B: Start orchestrator

Create `orchestrator/.env`:

```env
GROQ_API_KEY=your_groq_key
LLM_MODEL=llama-3.3-70b-versatile
RAG_SERVICE_URL=http://localhost:8000
RAG_TIMEOUT_MS=10000
PORT=4000
LOG_LEVEL=info
# optional: comma-separated extra CORS origins
# ALLOWED_ORIGINS=http://localhost:5173
```

Run service:

```bash
cd orchestrator
npm install
npm run dev
```

### Step C: Start frontend

```bash
cd frontend
npm install
npm start
```

Open `http://localhost:3000`.

## 6) Setup (Docker Compose)

At repo root (`deskmate/`), create `.env`:

```env
GROQ_API_KEY=your_groq_key
LLM_MODEL=llama-3.3-70b-versatile
```

Then run:

```bash
docker compose up --build
```

Endpoints:
- Frontend: `http://localhost:3000`
- Orchestrator: `http://localhost:4000`
- RAG service: `http://localhost:8000`

## 7) API Reference

### Orchestrator

- `GET /health`
- `POST /api/chat`
- `POST /api/debug`

Request body (`/api/chat` and `/api/debug`):

```json
{
  "message": "My VPN disconnects on Wi-Fi",
  "employeeId": "E1001"
}
```

Response shape (`/api/chat`):

```json
{
  "answer": "...",
  "tools_invoked": [
    {
      "tool": "rag_query",
      "input": {"query": "vpn disconnect on wifi", "top_k": 3},
      "output": {"results": [], "chunks_searched": 12, "top_similarity": 0.22},
      "latency_ms": 91
    }
  ],
  "rag_context": [],
  "errors": []
}
```

`/api/debug` adds:
- `debug_trace`
- `total_latency_ms`
- `prompt_sent_to_llm`
- `token_usage`

### RAG Service

- `GET /rag/health`
- `POST /rag/ingest`
- `POST /rag/query`

Query request:

```json
{
  "query": "VPN disconnection wifi",
  "top_k": 3
}
```

## 8) Data and Retrieval Notes

Current handbook file is `data/IT_Handbook.txt` (January 2026 version).
With the current chunking logic (`220` words, overlap `37`, min `20` words), ingestion currently produces `12` chunks from `9` section blocks; the short document header block is skipped as too small.

## 9) Observability

- Orchestrator uses Winston JSON logs (`service: orchestrator`).
- RAG service uses JSON-formatted Python logs (`service: rag-service`).
- Debug endpoint returns per-step trace and token usage, used directly by frontend `DebugPanel`.

## 10) Known Limitations

- No persistence for tickets or FAISS index across process restarts.
- No authentication/authorization on APIs.
- No streaming responses; full answer returned at end.
- No automated test suite is included in this repository.
- Frontend currently requests full debug payload for every message (extra response size/latency).
