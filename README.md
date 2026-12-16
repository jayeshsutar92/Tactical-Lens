# TacticalLens

**Spatial pitch geometry meets grounded AI tactical analysis.**  
TacticalLens combines an interactive `105×68m` / `68×105m` SVG tactics board, a deterministic spatial calculation engine, PostgreSQL `pgvector` knowledge retrieval, and Groq LLM synthesis (`openai/gpt-oss-120b`) into one full-stack TypeScript workspace.

---

## 1. The "Why" — Problem Statement

Football coaches, analysts, and fans generally face two broken workflows when dissecting match tactics:

- **Static tactics boards** let you drag player magnets around a pitch, but offer zero feedback on whether a passing lane is actually blocked, how compact a defensive block is, or where pressing traps force play.
- **Generic LLM chatbots** hallucinate player distances, passing angles, and tactical geometry because raw text prompts have no mathematical awareness of `(x, y)` pitch coordinates.

**TacticalLens bridges that gap:** every pitch scenario runs through deterministic spatial math first, retrieves relevant coaching theory via vector search, and only then asks the LLM to synthesize natural-language analysis anchored strictly to verified numbers.

---

## 2. Requirements & Product Scope

Core product workflows were shaped around practical coaching and tactical fan review:

- **Interactive Pitch Studio (`105×68m` & `68×105m`):** Drag-and-drop SVG board (`TacticalPitch.tsx`) supporting Horizontal and Vertical pitch rotation, 9 built-in formations (`4-3-3`, `4-2-3-1`, `4-4-2`, `3-2-4-1`, `3-5-2`, `5-3-2`, `5-4-1`, `4-1-4-1`, `3-4-3`) plus a `Custom` free-placement mode with custom player names, squad numbers, tactical roles, and ball-carrier assignment.
- **Scenario Management & Benchmarks:** Pre-built tactical scenarios (including 3 onboarding starter scenarios per new account and classic low-block benchmarks) alongside user-isolated create, edit/rebuild, copy, and re-analyze workflows.
- **Post-Analysis Deterministic Overlays:** Pre-analysis setups remain spoiler-free; once analysis completes, overlays unlock for either **Pressing Triggers & Traps** or **Low-Block & Space Denial**—visualizing color-coded passing lanes (`open` / `sterile_open`, `contested`, `blocked` with `×` interception points), overlapping cover-shadow cones, compactness hulls, Zone 14 lockdown alerts, and `1st_BLOCKER` / `LANE_LOCK` / `1st PRESS` badges.
- **Multi-Turn Tactical Q&A:** Persistent conversational follow-ups (`/api/v1/analysis/:id/follow-up`) storing recent turns in PostgreSQL so users can interrogate player positioning, counter-mechanisms, or broader tactical theory.

---

## 3. Architecture & Key Engineering Decisions

```text
React 19 + SVG Pitch (frontend/)
   └─▶ Express + Zod Boundary (backend-2/)
          ├─ 1. Validation & Bounds Check (105×68m, 11v11)
          ├─ 2. Deterministic Math Engine (tacticalEngine.ts + lowBlockGeometry.ts)
          ├─ 3. Vector RAG (Xenova/bge-small-en-v1.5 384-dim + PostgreSQL pgvector)
          └─ 4. Groq LLM (openai/gpt-oss-120b) + .strict() Zod + Fallback Engine
```

- **Deterministic Geometry First, LLM Second:** All distances, ball-carrier tracking, pressing vectors, funnel types (`touchline_lock`, `flank_funneling`, `central_compression`), cover-shadow cones, passing-lane raycasting, low-block line depth, and Zone 14 density are calculated in pure TypeScript before prompt assembly. Responses enforce a 10-section `.strict()` Zod schema (`FullTacticalAnalysisReport`) with defensive `z.preprocess()` normalization on `supporting_sources` and a deterministic fallback report generator if the LLM provider times out or fails—guaranteeing zero fabricated coordinates and zero 500 crashes.
- **RAG-Grounded Tactical Knowledge:** Curated UEFA/coaching principles are embedded in-process into 384-dimensional vectors using `@huggingface/transformers` (`Xenova/bge-small-en-v1.5` / `BAAI/bge-small-en-v1.5`, with an offline deterministic vector fallback) and queried via PostgreSQL `pgvector` cosine distance (`<=>`).
- **Security & Production Hardening:**
  - `HttpOnly`, `Secure`, `SameSite` JWT access + rotating refresh cookies with `bcrypt` (`cost >= 12`) password hashing and strict `user_id` ownership isolation across scenarios and analyses.
  - Layered, stateless CSRF protection (`csrfProtection.ts` + `client.ts`) combining Double-Submit Cookies (`csrf_token` + constant-time `crypto.timingSafeEqual` against `X-CSRF-Token`) with `Origin`/`Referer` whitelist and `Sec-Fetch-Site` Fetch Metadata validation—supporting cross-origin deployments without deprecated `csurf`.
  - Role-based access control (`requireAdmin` + `adminoftactics10@gmail.com` admin management console), tiered rate limiting (`globalApiLimiter`, `aiComputeLimiter`, `authRateLimiter`), `.strict()` Zod request schemas, and transactional Brevo magic-link password resets.

---

## 4. Key Challenges Solved

1. **Preventing AI Tunnel Vision in Follow-Up Q&A:** Early versions forced active board coordinates into every Q&A reply. Implemented three-way intent routing (`followUpIntent.ts`: `GENERAL_TACTICS` vs. `BOARD_ANALYSIS` vs. `HYBRID`) so general coaching questions receive pure tactical explanations while board-specific and hybrid questions remain anchored to verified geometry metrics.
2. **Migrating Email Delivery from Resend Sandbox to Brevo:** Replaced Resend's restricted sandbox sender with Brevo's transactional REST API (`emailService.ts`) backed by 32-byte SHA-256 hashed single-use reset tokens (`20m` expiry), anti-enumeration `200 OK` responses, and atomic DB transaction invalidation.
3. **Responsive SVG Coordinate Accuracy Across Viewports:** Combined inverse SVG CTM pointer mapping (`getScreenCTM().inverse()`), unified `PointerEvent` capture (`touchAction: 'none'`), fixed-width toolbar coordinate slots (zero hover layout shift), and upright Horizontal/Vertical label projections so dragging players works smoothly from `360px` Android screens to `1280px+` desktops.

---

## 5. User Feedback & Iteration Loop

Testing with initial users directly shaped key refinements across the workspace:

- **Natural General Tactics Q&A:** Testers asking broad formation comparisons (e.g., *"Why choose 4-2-3-1 over 4-3-3?"*) flagged that the assistant forced active match distances and Zone 14 numbers into the reply, directly driving the `GENERAL_TACTICS` / `BOARD_ANALYSIS` / `HYBRID` intent router.
- **Spoiler-Free Pre-Analysis Canvas & Navigation Clarity:** Feedback on pitch clutter led to hiding passing lanes until after **Analyze Scenario** runs, collapsing navigation into a clean left-side slide-out drawer, and fixing hover jitter on the pitch toolbar.
- **Mobile Ergonomics, Typography & Local DX:** Cross-device testing drove responsive single-column mobile forms/cards, **Syne Bold (700)** display typography (`--font-display`) for headings, KPIs, and jersey callouts (keeping body and Q&A copy in clean sans/mono fonts), and the root `start.bat` one-click launcher.

---

## 6. Tech Stack & Quick Start

| Layer | Stack |
| :--- | :--- |
| **Frontend (`frontend/`)** | React 19, TypeScript (~5.9), Vite (~8.3), React Router 7, Lucide Icons, Pure SVG Canvas |
| **Backend (`backend-2/`)** | Node.js 20+, Express 4, TypeScript (~5.7), Drizzle ORM, Zod, Vitest |
| **AI & Vector Search** | Groq SDK (`openai/gpt-oss-120b`), `@huggingface/transformers` (`Xenova/bge-small-en-v1.5`), PostgreSQL `pgvector` |
| **Auth & Email** | HttpOnly JWT + CSRF Double-Submit/Origin Guard, `bcrypt`, Brevo Transactional Email API |

### Prerequisites
- **Node.js** `v20+` & **npm** `v10+`
- **PostgreSQL** `15+` with the `pgvector` extension enabled (`CREATE EXTENSION IF NOT EXISTS vector;`)

### Environment Setup
Copy the templates and configure your local database and API keys:
- `backend-2/.env.example` → `backend-2/.env` (`DATABASE_URL`, `GROQ_API_KEY`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ADMIN_SEED_SECRET`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`)
- `frontend/.env.example` → `frontend/.env` (`VITE_API_BASE_URL=http://localhost:8000/api/v1`)

*(If `GROQ_API_KEY` or `BREVO_API_KEY` are omitted in local development, TacticalLens falls back to deterministic report generation and server-console reset links.)*

### Run the App

- **Option A — Windows One-Click (`start.bat`):**  
  Double-click `start.bat` at the repository root (or run `.\start.bat`) to install missing dependencies and launch both `backend-2` (`http://localhost:8000`) and `frontend` (`http://localhost:5173`) in separate terminal windows.
- **Option B — Manual Startup (Cross-Platform):**
  ```bash
  # Terminal 1 — Backend API (http://localhost:8000)
  cd backend-2 && npm install && npm run dev

  # Terminal 2 — Frontend App (http://localhost:5173)
  cd frontend && npm install && npm run dev
  ```

### Verification Commands
```bash
# Backend checks (116 tests across 15 suites)
cd backend-2 && npm run typecheck && npm test && npm run build

# Frontend checks
cd frontend && npm run lint && npx tsc --noEmit && npm run build
```
