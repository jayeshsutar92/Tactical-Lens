---
name: workspace-navigation
description: Procedural runbook for zero-discovery session orientation, targeted file inspection, and strict workspace scope boundaries.
---

# Workspace Navigation & Scope Skill

This skill provides procedural instructions for zero-discovery session orientation, targeted file inspection, and strict scope boundary enforcement across TacticalLens.

---

## 1. Overview & Orientation Standard

TacticalLens consists strictly of **`frontend/`** and **`backend-2/`**. There is **no legacy `backend/`** directory.

When starting a session or addressing a user prompt:
- **Never** perform broad recursive directory sweeps (`dir /s`, `find .`, `Get-ChildItem -Recurse`).
- **Never** read `node_modules/`, `dist/`, `.git/`, or `.env` files.
- **Always** orient immediately using the Canonical Directory Sitemap below and [`PROJECT_STATE.md`](file:///d:/Personal%20Project/Tactical-Lens/PROJECT_STATE.md).

---

## 2. Canonical Directory Sitemap

Use this lookup table to identify target files without exploratory searches:

| Domain / Responsibility | Layer | Primary File(s) |
| :--- | :--- | :--- |
| **Interactive Pitch Canvas** | Frontend | [`frontend/src/components/pitch/TacticalPitch.tsx`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/components/pitch/TacticalPitch.tsx) |
| **Player Inspector Panel** | Frontend | [`frontend/src/components/pitch/PlayerInspector.tsx`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/components/pitch/PlayerInspector.tsx) |
| **Scenario Builder & Edit Mode** | Frontend | [`frontend/src/pages/scenarios/ScenarioBuilderPage.tsx`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/pages/scenarios/ScenarioBuilderPage.tsx) |
| **Scenario List & Detail Views** | Frontend | [`frontend/src/pages/scenarios/ScenariosPage.tsx`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/pages/scenarios/ScenariosPage.tsx), [`ScenarioDetailPage.tsx`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/pages/scenarios/ScenarioDetailPage.tsx) |
| **Tactical Analysis Studio** | Frontend | [`frontend/src/pages/analysis/AnalysisPage.tsx`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/pages/analysis/AnalysisPage.tsx), [`AnalysisDetailPage.tsx`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/pages/analysis/AnalysisDetailPage.tsx) |
| **Landing Page** | Frontend | [`frontend/src/pages/landing/LandingPage.tsx`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/pages/landing/LandingPage.tsx) |
| **Frontend API Clients** | Frontend | [`frontend/src/api/services/scenarios.ts`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/api/services/scenarios.ts), [`analysis.ts`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/api/services/analysis.ts) |
| **Frontend Router** | Frontend | [`frontend/src/router/routes.tsx`](file:///d:/Personal%20Project/Tactical-Lens/frontend/src/router/routes.tsx) |
| **Spatial Tactical Engine** | Backend | [`backend-2/src/engine/tacticalEngine.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/engine/tacticalEngine.ts) |
| **Pitch Zones (18 Zones)** | Backend | [`backend-2/src/engine/pitchZones.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/engine/pitchZones.ts) |
| **Scenario Validator Tool** | Backend | [`backend-2/src/engine/validationTool.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/engine/validationTool.ts) |
| **AI Orchestrator Pipeline** | Backend | [`backend-2/src/engine/orchestrator.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/engine/orchestrator.ts) |
| **Groq LLM Client** | Backend | [`backend-2/src/integrations/groqClient.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/integrations/groqClient.ts) |
| **Embeddings (Xenova BGE)** | Backend | [`backend-2/src/services/embeddingService.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/services/embeddingService.ts) |
| **Knowledge & RAG Service** | Backend | [`backend-2/src/services/knowledgeService.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/services/knowledgeService.ts) |
| **Scenario CRUD & Service** | Backend | [`backend-2/src/routes/scenarioRoutes.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/routes/scenarioRoutes.ts), [`scenarioService.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/services/scenarioService.ts) |
| **PostgreSQL & Drizzle Schema** | Backend | [`backend-2/src/db/schema.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/db/schema.ts), [`index.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/db/index.ts) |
| **Zod Request Schemas** | Backend | [`backend-2/src/schemas/scenario.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/schemas/scenario.ts), [`analysis.ts`](file:///d:/Personal%20Project/Tactical-Lens/backend-2/src/schemas/analysis.ts) |

---

## 3. Targeted Navigation Runbook

### Step 1: Session Kickoff & Orientation
1. Check [`PROJECT_STATE.md`](file:///d:/Personal%20Project/Tactical-Lens/PROJECT_STATE.md) for the latest project status, completed phases, and active routes.
2. Formulate your implementation plan using the Canonical Directory Sitemap without listing or sweeping parent directories.

### Step 2: Scope Identification & Isolation
Categorize the incoming user request into one of three scopes:
- **Scope A: Frontend-Only**
  - Prompt specifies UI, SVG pitch canvas, React pages, or client navigation.
  - **Constraint:** Do not inspect, read, or execute commands inside `backend-2/`.
- **Scope B: Backend-Only**
  - Prompt specifies Express routes, spatial calculations, Groq inference, or PostgreSQL persistence.
  - **Constraint:** Do not inspect, read, or execute commands inside `frontend/`.
- **Scope C: Full-Stack Feature (Strict End-to-End)**
  - Prompt explicitly requests endpoint parity and frontend integration (e.g. `PUT`/`PATCH` scenario update).
  - Inspect backend route/schema first, then client API service, then page component.

### Step 3: Targeted File Read
- Issue targeted `read_file` calls directly on the affected file and its immediate imports in a single turn.
- Never run search queries across the whole repository when the file location is known from the sitemap.

### Step 4: Scoped Verification
Execute verification strictly for the workspace modified:
- **Frontend changes:** `npm --prefix frontend run lint; npx --prefix frontend tsc -b frontend`
- **Backend changes:** `npm --prefix backend-2 run typecheck; npm --prefix backend-2 test`

---

## 4. Prohibited vs. Compliant Navigation Patterns

### Pattern Comparison

| Operation | ❌ Prohibited Anti-Pattern | ✅ Compliant Pattern |
| :--- | :--- | :--- |
| **Finding Pitch Code** | `Get-ChildItem -Recurse -Filter "*pitch*"` across entire root | Read `frontend/src/components/pitch/TacticalPitch.tsx` directly |
| **Checking Backend API** | `dir /s backend-2` listing hundreds of files | Read `backend-2/src/routes/scenarioRoutes.ts` directly |
| **Frontend Task** | Reading `backend-2/src/...` during a frontend CSS/UI request | Limit inspection exclusively to `frontend/src/...` |
| **Checking State** | Running exploratory grep commands on fresh sessions | Read `PROJECT_STATE.md` at root |
| **Excluded Folders** | Grepping through `node_modules/` or `dist/` | Never target ignored or build output folders |

---

## 5. Scope Exclusion List

The following paths must **never** be targeted for reading, scanning, or modification:
- `node_modules/` (third-party dependencies)
- `dist/` or `build/` (build output)
- `.git/` (git internal database)
- `.env` files (contains private secrets; inspect `.env.example` instead)
- `backend/` (does not exist in repository root)
