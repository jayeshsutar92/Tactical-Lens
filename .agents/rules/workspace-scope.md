# Workspace Navigation & Scope Guardrails

> **TacticalLens Workspace Navigation Standard**  
> Mandatory rules, repository architecture mapping, and scope boundaries for all AI agent workflows and developer sessions.

---

## 1. Canonical Repository Architecture Map

TacticalLens consists strictly of two active application codebases at the repository root. **There is no legacy `backend/` directory in the repository.**

```text
Tactical-Lens/
├── .agents/                    # Central guidelines, security rules, and engineering standards
│   └── rules/                  # Specific operational rules (security.md, workspace-scope.md)
├── .skills/                    # Reusable procedural runbooks (code-quality, secure-coding, etc.)
│   └── workspace-navigation/   # Procedural runbook for targeted navigation
├── backend-2/                  # ACTIVE BACKEND (Node.js + Express + TypeScript REST API)
│   ├── src/
│   │   ├── config/             # Environment configuration (env.ts)
│   │   ├── controllers/        # Express request controllers (scenario, analysis, health, knowledge)
│   │   ├── db/                 # PostgreSQL pool, connection checks, and Drizzle ORM schema
│   │   ├── engine/             # 105×68m pitch geometry, tactical engine, zones & fallback
│   │   ├── integrations/       # Groq LLM client (llama-3.3-70b-versatile)
│   │   ├── middleware/         # Zod validation, error handling, structured logging
│   │   ├── routes/             # Versioned Express routes (/api/v1/...)
│   │   ├── schemas/            # Zod validation schemas (scenario, analysis, knowledge)
│   │   ├── services/           # Scenario, analysis, embeddings & knowledge services
│   │   └── utils/              # Custom errors and structured logger
│   └── test/                   # Vitest unit & integration test suites
│
├── frontend/                   # ACTIVE FRONTEND (React 19 + TypeScript + Vite)
│   ├── src/
│   │   ├── api/                # API client services (scenarios, analysis, health, knowledge)
│   │   ├── components/
│   │   │   ├── analysis/       # Tactical report viewer & follow-up chat
│   │   │   ├── common/         # Atomic UI components (Badge, Button, Card, Modal, Input)
│   │   │   ├── navigation/     # App navigation bar & footer
│   │   │   └── pitch/          # TacticalPitch.tsx (105×68m SVG pitch) & PlayerInspector
│   │   ├── layouts/            # AppLayout container shell
│   │   ├── pages/              # LandingPage, ScenarioBuilderPage, ScenarioDetailPage, etc.
│   │   ├── router/             # React Router v7 routes
│   │   ├── types/              # Domain TypeScript interfaces (scenario, analysis, api)
│   │   └── utils/              # Zones, formations presets, formatters
│   └── package.json
│
├── PROJECT_STATE.md            # Lightweight persistent state snapshot for instant orientation
└── README.md                   # User-facing documentation & architecture overview
```

---

## 2. Zero-Discovery Orientation Standard

### The Rule
On fresh daily sessions or new conversational turns, **never run broad exploratory discovery commands** (such as recursive directory trees `dir /s`, `find .`, `Get-ChildItem -Recurse`, or indiscriminate grep scans across the whole workspace).

1. **Immediate Orientation:** Refer directly to the canonical architecture map above and [`PROJECT_STATE.md`](file:///d:/Personal%20Project/Tactical-Lens/PROJECT_STATE.md).
2. **Deterministic Layout:** Know where components live without searching:
   - Pitch rendering and SVG coordinates $\rightarrow$ `frontend/src/components/pitch/TacticalPitch.tsx`.
   - Scenario creation, edit & rebuild $\rightarrow$ `frontend/src/pages/scenarios/ScenarioBuilderPage.tsx`.
   - Spatial math, pressing vectors, cover shadows $\rightarrow$ `backend-2/src/engine/tacticalEngine.ts`.
   - Scenario CRUD & PostgreSQL persistence $\rightarrow$ `backend-2/src/routes/scenarioRoutes.ts` & `scenarioService.ts`.
   - Local embeddings & vector search $\rightarrow$ `backend-2/src/services/embeddingService.ts` & `knowledgeService.ts`.
   - Groq AI inference & 10-section report $\rightarrow$ `backend-2/src/integrations/groqClient.ts` & `engine/orchestrator.ts`.

---

## 3. Targeted File-Reading & Scope Guardrails

### 3.1 Ban Broad Directory Sweeps
- **Prohibited:** Never run recursive scans of the entire repository or inspect ignored/generated folders:
  - `node_modules/` (dependency internals)
  - `dist/` or `build/` (compiled build artifacts)
  - `.git/` (VCS internal database)
  - `.env` files (contains confidential environment credentials; refer only to `.env.example`)
- **Prohibited:** Never execute blanket search commands across the root without file type or path filters.

### 3.2 Targeted Inspection Only
- Read **only** the specific files, components, or backend layers directly relevant to the user's active prompt.
- When an edit or fix is needed:
  1. Inspect the target file directly.
  2. Inspect only its immediate imported dependencies or shared schemas if types are affected.
  3. Batch independent reads in parallel in a single turn rather than chaining one read per turn.

### 3.3 Strict Workspace Isolation
- **Frontend-Only Tasks:** When the user prompt specifies `frontend/` (e.g. UI bugfix, pitch canvas update, landing page enhancement), agents must **never** inspect, edit, or execute commands inside `backend-2/`.
- **Backend-Only Tasks:** When the user prompt specifies `backend-2/` (e.g. spatial math algorithm, API endpoint parity, database schema migration), agents must **never** touch or modify `frontend/`.
- **No Non-Existent Legacy Backend:** There is **no legacy `backend/`** directory. Do not attempt to search for, inspect, or reference a non-existent root `backend/` folder.

---

## 4. Persistent State Snapshot (`PROJECT_STATE.md`)

To eliminate redundant exploratory turns across sessions, the repository maintains a lightweight [`PROJECT_STATE.md`](file:///d:/Personal%20Project/Tactical-Lens/PROJECT_STATE.md) at the root directory.

- **Contents:**
  - Active directories and their exact technology stacks.
  - Completed phases and features.
  - Work in progress or upcoming modules (e.g. Dedicated Defense Analysis Module).
  - Common operational verification commands.
- **Maintenance:** Update this snapshot whenever major architectural capabilities or new routes are completed.
