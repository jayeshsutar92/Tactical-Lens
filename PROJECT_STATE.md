# TacticalLens — Project State Snapshot

> **Instant Orientation File for AI Agents & Developers**  
> Read this file first on fresh sessions. Do not run broad directory sweeps.

---

## 1. Active Repository Structure

The repository root contains strictly two application codebases:

```text
Tactical-Lens/
├── frontend/     # Active React 19 + TypeScript + Vite frontend
├── backend-2/    # Active Node.js + Express + TypeScript + PostgreSQL backend
├── .agents/      # Standards, rules, and guidelines (security, workspace scope)
├── .skills/      # Procedural execution skills
└── README.md     # Project overview and architecture documentation
```

> **Note:** There is **NO** legacy `backend/` directory in the repository.

---

## 2. Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript (~5.9), Vite (~8.3), React Router 7, Pure SVG Canvas (105×68m pitch), Lucide Icons |
| **Backend API** | Node.js (v20+), Express 4, TypeScript (~5.7), Drizzle ORM, Zod, Vitest |
| **Spatial Engine** | Deterministic 105×68m pitch geometry, 18-zone mapping (Zone 14, half-spaces), Euclidean pressing vectors, cover-shadow cones, passing lane detection, low-block vertical compactness |
| **Vector RAG** | `@huggingface/transformers` (`Xenova/bge-small-en-v1.5`, 384-dim dense vectors), PostgreSQL `pgvector` cosine similarity (`<=>`), deterministic fallback vector generator |
| **LLM Inference** | Groq SDK (`GROQ_API_KEY_0` for Analysis Studio & follow-up chat; `GROQ_API_KEY_1` for LangGraph Agent; both on `openai/gpt-oss-120b`), strict Zod validation for 10-section tactical report, deterministic fallback report generator |
| **Database** | PostgreSQL 15+ (`scenarios`, `analyses`, `conversation_messages`, `knowledge_documents`, `knowledge_chunks`) |

---

## 3. Completed Capabilities & Phases

- [x] **Backend-2 Foundation (Phase 1):**
  - Express REST API with versioned routes (`/api/v1/health`, `/api/v1/scenarios`, `/api/v1/analysis`, `/api/v1/knowledge`).
  - Drizzle ORM schema mirroring PostgreSQL tables, centralized error handling, and structured request logging.
- [x] **Deterministic Tactical Engine (Phase 2):**
  - 105×68m FIFA pitch bounds checking and player count validation.
  - 18 pitch zones extraction (Band 1–6, Left/Center/Right channels, Zone 14 pocket).
  - Pressing vectors, primary/secondary presser detection, pressing funnels (Inside, Outside, Sideline trap).
  - Cover-shadow cone projections and passing lane classification (`Blocked`, `Contested`, `Open`).
  - Low-block ("haramball") vertical compactness, Zone 14 central screening density, and step-out pressing triggers.
- [x] **Deterministic Low-Block ("Haramball") Geometry Engine & Schemas (Phase 1 Upgrade):**
  - Added `backend-2/src/services/lowBlockGeometry.ts` (`analyzeLowBlockGeometry`) calculating vertical line-to-line depth, horizontal block width, goal-line depth, Zone 14 & half-space lockdown, `1st_BLOCKER` / `LANE_LOCK` assignments relative to the ball carrier, outgoing passing-lane classification (`blocked` with `(x, y)` interception point & defender metadata, `contested` with `closingTimeSeconds <= 1.5`, and `sterile_open`), and `weakSideSwitchAvailable` (`>18m` unscreened far-flank width).
  - Extended `backend-2/src/schemas/analysis.ts` with `.strict()` optional schemas (`lowBlockMetrics`, `blockerAssignments`, `zone14Control`, `weakSideSwitchAvailable`) and populated them deterministically across `TacticalEngine`, `FallbackReportEngine`, and `TacticalAgentOrchestrator` while keeping existing pressing analyses backward-compatible.
- [x] **Groq Low-Block Prompt Mode & Classic Low-Block Pre-Built Library (Phase 2 Upgrade):**
  - Updated `backend-2/src/engine/prompts.ts` (`SYSTEM_TACTICAL_ANALYST`, `buildAnalysisPrompt`, `buildFollowUpPrompt`) with dedicated **Low-Block / Space-Denial Mode** instructions evaluating Block Integrity & Compression, `1st_BLOCKER` / `LANE_LOCK` containment, Zone 14 lockdown, outgoing pass classifications (`blocked` / `contested` / `sterile_open`), and geometry-grounded counter-block solutions (`weakSideSwitchAvailable`, third-man combinations, half-space overloads), strictly prohibiting invented coordinates or jersey numbers.
  - Added two concise `low_block` tactical theory documents in `backend-2/src/services/knowledgeService.ts` for RAG retrieval (`1st_BLOCKER` / `LANE_LOCK` screening and weak-side switch / third-man unlocks).
  - Created `backend-2/src/db/prebuiltLowBlockScenarios.ts` (3 classic low-block scenarios: *Inter vs Barcelona 2010 5-4-1*, *Atlético Madrid 4-4-2 Central Lockdown & Weak-Side Switch Window*, and *Deep 5-3-2 Box Bunker*) and wired `backend-2/src/scripts/assignPrebuiltScenarios.ts` (`npm run assign:prebuilt`) to assign them idempotently and exclusively to `Admin Parker` (`adminoftactics10@gmail.com`).
- [x] **Post-Analysis Low-Block SVG Overlays & Analysis Focus Selector (Phase 3 Upgrade):**
  - Extended `frontend/src/types/analysis.ts` and `frontend/src/utils/passingLanes.ts` (`computeConvexHull`, `lowBlockMetrics.outgoing_passing_lanes` resolution, and `1st_BLOCKER`/`LANE_LOCK` cover-shadow cones).
  - Created `frontend/src/components/analysis/AnalysisFocusSelector.tsx` (`Pressing Triggers & Traps` vs `Low-Block & Space Denial`) and wired it into `ScenarioBuilderPage.tsx` (preserving `Tactical Situation`), `AnalysisPage.tsx` (passing focus tags inside `.strict()` `focus_areas`), and `AnalysisDetailPage.tsx`.
  - Updated `TacticalPitch.tsx` to render strictly post-analysis overlays (`hasAnalysisResult`) in both Horizontal (`105×68m`) and Vertical (`68×105m`) orientations: Double-Bank Compactness Hull (`BLOCK HULL`), Overlapping Cover-Shadow Cones, upright `1st BLOCKER` & `LANE LOCK` rings/badges, Zone 14 Lockdown Indicator (`ZONE 14 LOCKED`), and color-coded passing lanes (`sterile_open`/`open` green solid, `contested` amber dashed, `blocked` red dashed + `×` interception marker) with dedicated toolbar toggles (`Block Hull`, `Cover Shadows`, `Passing Lanes`, `Zone 14`).
- [x] **AI, Vector RAG & Orchestration Layer (Phase 3):**
  - Local dense embeddings (`Xenova/bge-small-en-v1.5`) with offline fallback.
  - PostgreSQL vector knowledge retrieval and tactical literature seeding.
  - Groq LLM integration enforcing the 10-section `FullTacticalAnalysisReport` schema via Zod, with explicit object-schema examples in `prompts.ts` and defensive `z.preprocess()` normalization on `supporting_sources` (`sourceCitationSchema` in `backend-2/src/schemas/analysis.ts`) so plain-string source entries normalize cleanly without triggering fallback reports.
  - Sequential single-agent orchestrator and intent-aware follow-up conversational Q&A endpoint (`/api/v1/analysis/:id/follow-up`) classifying `GENERAL_TACTICS` vs. `BOARD_ANALYSIS` vs. `HYBRID` via `backend-2/src/engine/followUpIntent.ts`—answering general football coaching questions cleanly without forcing active scenario coordinates while preserving strict deterministic geometry grounding for board-specific and hybrid ties.
- [x] **Frontend UI & Scenario Builder:**
  - True-to-scale interactive SVG pitch canvas (105×68m).
  - Full player drag-and-drop repositioning with clean pointer release and `Escape`/click-to-deselect.
  - 9 formations supported for both Attacking and Defending sides (`4-3-3`, `4-2-3-1`, `4-4-2`, `3-2-4-1`, `3-5-2`, `5-3-2`, `5-4-1`, `4-1-4-1`, `3-4-3`).
  - Player inspector panel with live player name and tactical role editing.
  - Dedicated TacticalLens Landing Page (`/`) simplifying tactical concepts.
  - Scenario list, scenario detail, analysis report viewer, and history archive.
- [x] **Scenario Edit & Rebuild Workflow:**
  - Backend parity: `PUT` and `PATCH` `/api/v1/scenarios/:scenario_id` with Zod validation.
  - Edit/Rebuild buttons on scenario cards, detail page, history list, analysis report header, and pitch preview.
  - Strict spatial integrity: Verbatim preservation of all 22 player `(x, y)` coordinates, roles, and custom names.
  - Dual saving: in-place update, save as new copy, and update & re-analyze.
- [x] **Enterprise Security Hardening:**
  - Strict CORS whitelist configuration preventing untrusted cross-origin requests.
  - Tiered rate limiting: `globalApiLimiter` (100 req / 15 min), `aiComputeLimiter` (10 req / 1 min), and `authRateLimiter` (5 req / 15 min).
  - Layered, stateless CSRF protection (`backend-2/src/middleware/csrfProtection.ts` + `frontend/src/api/client.ts`): blends the Double-Submit Cookie pattern (`csrf_token` readable cookie + `X-CSRF-Token` header verified via `crypto.timingSafeEqual`) with `Origin`/`Referer` whitelist and Fetch Metadata (`Sec-Fetch-Site`) perimeter validation across `POST`/`PUT`/`PATCH`/`DELETE` routes on `/api/v1/*`, hydrated via `GET /api/v1/auth/csrf-token` and rotated on `/login`, `/register`, `/refresh` (and cleared on `/logout`) with `SameSite=None; Secure` support in cross-origin production deployments.
  - Helmet HTTP security headers with cross-origin resource policy.
  - Production database error sanitization preventing schema/constraint leaks.
  - Request body parser limits (500kb max) and `.strict()` Zod schema validation across all endpoints.
  - Admin guard protection (`X-Admin-Secret`) on knowledge vector seeding.
- [x] **User Authentication & Data Isolation (Phase 4):**
  - Database schema and automated migration for `users`, `refresh_tokens`, and `password_reset_tokens` with relational foreign keys.
  - Password hashing with bcrypt (cost factor >= 12).
  - Short-lived JWT access tokens and rotating refresh tokens stored in `HttpOnly`, `Secure`, `SameSite=Strict` cookies in dev/test (`SameSite=None; Secure` in cross-site production), paired with a JS-readable `csrf_token` double-submit cookie.
  - Auth endpoints (`/api/v1/auth`): `/csrf-token`, `/register`, `/login`, `/refresh`, `/logout`, `/forgot-password`, `/reset-password`, `/me`, `/profile`.
  - Constant-time password verification and generic error messages (`"Invalid email or password"`) preventing user enumeration.
  - 32-byte crypto random reset tokens with SHA-256 database hashing, 20-minute expiry, atomic single-use invalidation, active session revocation on password reset, and live **Brevo** email delivery (`EmailService` via `POST https://api.brevo.com/v3/smtp/email` -> `${FRONTEND_URL}/reset-password?token=<rawToken>`) without exposing tokens in API responses.
  - User-scoped scenario persistence: Scenarios track `user_id`, preventing unauthorized cross-user modifications and deletions (HTTP 403 Forbidden).
- [x] **Frontend Authentication UI, Route Gating & User Isolation (Phase 5):**
  - Animated auth flow views (`/login`, `/register`, `/forgot-password`, `/reset-password`) with inline field validation, password complexity checklist, and loading states.
  - Public Landing Page (`/`) paired with `ProtectedRoute` session gating on all core workspace routes (`/dashboard`, `/builder`, `/scenarios`, `/analysis`, `/history`) and header user profile/sign-out menu.
  - Cookie-based `ApiClient` (`credentials: 'include'`) with automatic `X-CSRF-Token` attachment (`readCsrfCookie` + in-memory cache + `GET /api/v1/auth/csrf-token` hydration) on state-changing requests and single-flight silent token refresh (`POST /api/v1/auth/refresh`) on `401 Unauthorized` responses—zero auth tokens stored in browser storage.
  - Strict User A / User B isolation: `localStorage` caches (`recentAnalyses.ts`) scoped by `userId` and cleared on logout, legacy un-scoped keys purged, and `AppLayout` keyed by active `user.id` to tear down all in-memory state on account switches.
- [x] **Admin Pre-Built Library & 3-Scenario User Onboarding (Phase 6):**
  - Assigned all pre-built tactical scenarios exclusively to `Admin Parker` (`adminoftactics10@gmail.com`) via `backend-2/src/scripts/assignPrebuiltScenarios.ts` (`npm run assign:prebuilt`) driven by `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars, removing all unowned/global rows.
  - Separated the 3 core starter example scenarios into `backend-2/src/db/starterScenarios.ts` and wired `POST /api/v1/auth/register` to atomically seed only those 3 starter scenarios for every newly registered user inside a database transaction.
  - Enforced strict authentication (`requireAuth`) and strict `user_id` ownership isolation across all `/api/v1/scenarios` and `/api/v1/analysis` endpoints so normal users only access their own scenarios and analyses.
- [x] **Interactive Passing Lines & Cover Shadow Pitch Visualization:**
  - Added `frontend/src/utils/passingLanes.ts` to resolve backend `PassingLaneMetric` coordinates/player targets and compute live passing lanes (`open`, `contested`, `blocked_by_cover_shadow`) and cover-shadow cones.
  - Updated `TacticalPitch.tsx` to render solid green open lanes, dashed amber contested lanes, and dashed red blocked lanes terminating at the intercepting defender's cover shadow with a circular `×` cutoff badge.
  - Gated passing lane lines and the `Passing Lanes` overlay toggle behind active analysis completion (`spatialMetrics` present or explicit `showPassingLanes`), keeping pre-analysis scenario configuration/editing pitches clean while allowing post-analysis toggling during report review.
- [x] **Horizontal / Vertical Pitch Orientation Toggle:**
  - Added `frontend/src/utils/pitchProjection.ts` (`projectPoint`, `unprojectPoint`, `projectRect`, `getPitchViewport`) to project canonical `105×68m` coordinates into `68×105m` vertical view (attacking bottom-to-top) while keeping canonical API payloads untouched.
  - Added a `Horizontal` / `Vertical` segmented toggle in `TacticalPitch.tsx` updating turf stripes, pitch markings, Zone 14, defending block, cover shadows, passing lines, pressing vectors, upright player badges/labels, and `getScreenCTM()`-backed drag-and-drop pointer mapping.
  - Eliminated pitch toolbar hover layout shift/jitter by permanently mounting the coordinate/status slot (`105 × 68m Pitch • Drag Players` / live hover `x/y`) inside a fixed-width `.pl-pitch-coords-slot` alongside `flex-nowrap` `.pl-pitch-controls`.
- [x] **Responsive Frontend Overhaul (Mobile 360–430px, Tablet 768–1024px, Desktop 1280px+):**
  - Updated `frontend/src/index.css` (`overflow-x: clip` preventing horizontal page scroll without breaking sticky headers) and `frontend/src/styles/components.css`, `auth.css`, and `landing.css` with responsive spacing, typography, modal sizing, and touch-action improvements.
  - Upgraded `AppLayout.tsx` & `AppHeader.tsx` (`WorkspaceDrawer`): slide-over overlay drawer with backdrop, `min-height: 44px` tap targets, and auto-close on route navigation below `1024px`; smooth docked collapsible left rail at `>= 1024px`.
  - Upgraded `TacticalPitch.tsx` with unified `PointerEvent` + `setPointerCapture` drag handling (`touchAction: 'none'` on draggable player/ball nodes so Android Chrome dragging works smoothly without scrolling), responsive aspect-ratio `.pl-pitch-stage` sizing across Horizontal (`113/76`) & Vertical (`76/113`) views, and flex-wrapping toolbar controls keeping `.pl-pitch-coords-slot` anchored cleanly.
  - Replaced rigid desktop grids across `ScenarioBuilderPage.tsx`, `ScenarioDetailPage.tsx`, `AnalysisPage.tsx`, `PlayerInspector.tsx`, `AnalysisFocusSelector.tsx`, `DashboardPage.tsx`, `ScenariosPage.tsx`, `HistoryPage.tsx`, `AnalysisDetailPage.tsx`, `AnalysisReportView.tsx`, `SpatialMetricsCard.tsx`, `KnowledgeSourcesCard.tsx`, `FollowUpConversation.tsx`, `ProfileModal.tsx`, and `AdminPage.tsx` (desktop table + `< 768px` mobile card directory) so all cards, tabs, segmented toggles, inquiry chips, and tables adapt cleanly without horizontal overflow.
- [x] **Display Typography System (`Syne Bold 700`):**
  - Loaded Google Font `Syne:wght@700` in `frontend/index.html` and mapped `--font-display: 'Syne', sans-serif` in `frontend/src/index.css` with reusable `.font-display`, `.pl-kpi-value`, and `.pl-formation-heading` classes in `frontend/src/styles/components.css`.
  - Applied `--font-display` (`font-weight: 700`) selectively to page/hero/section headings, card & modal titles, `TacticalLens` brand wordmarks, Dashboard/Admin KPI metrics, team formation headers, and `TacticalPitch.tsx` / `PlayerInspector.tsx` jersey number & Zone 14 callouts while keeping body copy, buttons, and AI report/Q&A text in `var(--font-sans)` / `var(--font-mono)`.
- [x] **Admin Role Privileges & User Management Console:**
  - Verified idempotent `role` column migration in `backend-2/src/db/migrate.ts` (`role VARCHAR(50) NOT NULL DEFAULT 'user'`) and added `backend-2/src/scripts/grantAdminPrivileges.ts` (`npm run grant:admin`) to assign `role = 'admin'` for `Admin Parker` (`adminoftactics10@gmail.com`).
  - Added server-side RBAC middleware `requireAdmin` (`backend-2/src/middleware/requireAdmin.ts`) verifying both the verified JWT `role` claim and live PostgreSQL `role`/`is_active` state.
  - Added `/api/v1/admin` routes (`GET /users`, `PATCH /users/:id/role`, `DELETE /users/:id`) protected by `adminApiLimiter`, `requireAuth`, `requireAdmin`, and `.strict()` Zod validation (`backend-2/src/schemas/admin.ts`), returning sanitized user fields with per-user scenario counts, blocking self-demotion/self-deletion, and cleaning up owned scenarios/analyses/tokens atomically in `db.transaction(...)`.
  - Added admin-gated frontend route (`AdminRoute`), API client (`frontend/src/api/services/admin.ts`), drawer navigation entry (rendered exclusively for `role === 'admin'`), and `AdminPage.tsx` with role toggles and delete confirmation modal.
- [x] **Brevo Email Password Reset Link Flow:**
  - Removed the `resend` SDK dependency cleanly and configured `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` (defaulting to `TacticalLens`), and `FRONTEND_URL` (defaulting to `http://localhost:5173`) in `backend-2/src/config/env.ts` and `backend-2/.env.example`.
  - Rewrote `backend-2/src/services/emailService.ts` to call Brevo's transactional REST API (`POST https://api.brevo.com/v3/smtp/email` with `api-key` header and timeout guard), sending branded HTML + plain-text password reset links with sanitized error diagnostics and a server-side console fallback only in non-production environments when `BREVO_API_KEY` is unset.
  - Preserved `AuthService.forgotPassword` and `AuthService.resetPassword` hardening: zero token leakage in HTTP responses, anti-enumeration `200 OK` responses, atomic `db.transaction(...)` token burn + password update + refresh token revocation, and 20-minute single-use token validation.
  - Updated `frontend/src/types/auth.ts` and `frontend/src/pages/auth/AuthPage.tsx` to remove dev token UI / manual token entry, show inbox confirmation after reset requests, validate `?token=` query params on `/reset-password`, and redirect to `/login` on completion.
- [x] **Pure Custom Lineup Mode, Left-Side Collapsible Navigation Panel & Clean Auth/Dashboard UX:**
  - Added dedicated `Custom` (`Custom Lineup (Free Placement)`) formation option in `frontend/src/utils/formations.ts` alongside all existing presets (`4-3-3`, `4-2-3-1`, `3-2-4-1`, `3-5-2`, `4-4-2`, `5-3-2`, `5-4-1`, `3-4-3`, `4-1-4-1`), with `generateNeutralCustomGrid`, `mirrorTeamShape`, `convertSetupToCustom`, and full `TACTICAL_ROLES` selector in `PlayerInspector.tsx`.
  - Updated `ScenarioBuilderPage.tsx` to preserve all coordinates, custom names, jersey numbers, and roles when switching into Custom mode, plus quick actions (`Reset to Neutral Grid`, `Mirror Shape`, `Start from Current Shape as Custom`).
  - Positioned the minimal panel toggle (`PanelLeftOpen` / `PanelLeftClose`) on the left side of the sticky `54px` header (`AppHeader.tsx` + `components.css`) paired neatly with `TacticalLens` branding, alongside status/AI badges (`API Connected`, `Groq AI`) on the right.
  - Clicking the left-side toggle smoothly slides open/collapses the left navigation panel (`#workspace-left-drawer`) with exact top-to-bottom sequence: **Profile Name** (avatar + full name + `My Profile` / `Sign Out`), **Dashboard**, **Match Session**, **Scenario Builder**, **AI Analysis**, and **History of analysis**, closing cleanly on item selection, outside click, Escape key, or re-toggle, while keeping pitch width unobstructed (`1560px` container).
  - Removed the route-gated `"Sign in to continue to <path>."` redirect banner in `AuthPage.tsx` on logout/unauthenticated redirects and removed the `"Landing Overview"` button from `DashboardPage.tsx`.
  - Extended PostgreSQL `users` table & Drizzle schema (`mobile_number`, `favorite_club`, `preferred_role`, `tactical_style`) and added authenticated `GET /api/v1/auth/me` + `.strict()` Zod-validated `PATCH /api/v1/auth/profile` persistence (`ProfileModal.tsx`).
- [x] **Engineering-Led `README.md` & One-Click Windows Launcher:**
  - Added root `start.bat` convenience script launching `backend-2` and `frontend` dev servers without altering application code.
  - Rewrote root `README.md` as a concise engineering and product brief covering the problem statement, requirements/scope, deterministic-first + RAG + security architecture decisions, solved challenges, user feedback iteration loop, and quick-start guide.
- [x] **Core LangGraph Agent, Football Guardrail & Scenario Tools (`backend-2/`):**
  - Installed `@langchain/langgraph`, `@langchain/core`, and `@langchain/groq` in `backend-2/` and added canonical `105×68m` formation presets + `[1..104] × [1..67]` coordinate clamping (`backend-2/src/data/formations.ts`).
  - Defined `TacticalAgentState` (`backend-2/src/agent/state.ts`) with `messagesStateReducer`, immutable server-populated `userId`, `activeScenarioId`, `domainAllowed`, `boardMutated`, `lastToolResult`, `pendingConfirmation`, and `toolsUsed`.
  - Built Zod-validated LangChain tools (`backend-2/src/agent/tools.ts`) scoped to `userId` and `activeScenarioId` with concise 7-8 word tool descriptions and compact mutation confirmations: `search_tactical_rag` (`Xenova/bge-small-en-v1.5` 384-dim `pgvector` search), `create_scenario` (relaxed `tactical_situation` tool schema `max(300)` with `normalizeDbString` clamping to PostgreSQL `varchar(100)` / `varchar(255)` bounds), `update_scenario` (renaming/updating `title`, `description`, `tactical_situation`, `match_phase`), `delete_scenario` (HITL-protected board deletion), `rename_player` (lightweight name/jersey rename by `target` across either team without altering `(x, y)` coordinates), `update_players_and_ball` (supports `newName` / `newJerseyNumber` renaming alongside `[1..104] × [1..67]` coordinate updates without mutating unmentioned positions), `run_geometry_analysis` (`TacticalEngine`), plus reusable Preset CRUD tools (`create_preset`, `update_preset`, `delete_preset`) backed by `tactical_presets` (`backend-2/src/db/schema.ts`, `migrate.ts`, `PresetService`).
  - Wired `StateGraph` (`backend-2/src/agent/graph.ts`) with `MemorySaver` checkpointer (`thread_id`), `guardrail_node` (football-only gate blocking off-topic prompts directly to `END` before RAG/tools while short-circuiting pure greetings, small talk, thanks, goodbyes, and meta-questions straight from `guardrail_node` -> `END` with `domainAllowed: true` and zero LLM tokens or bound tool schemas), `router_agent_node` (`ChatGroq` routed to `config.groqAgentApiKey` / `GROQ_API_KEY_1` and `config.groqAgentModel` / `GROQ_AGENT_MODEL` defaulting to `openai/gpt-oss-120b` with 6-message `trimAgentMessages` windowing while preserving full `MemorySaver` history — separate from Analysis Studio & follow-up Q&A on `GROQ_API_KEY_0` / `openai/gpt-oss-120b` — plus bounded 1-attempt `400 tool_use_failed` corrective retry and clean `429` rate-limit handling), conditional `ToolNode` loop, and `confirm_destructive_node` calling `interrupt()` before executing `delete_preset` or `delete_scenario` (clearing `activeScenarioId` on confirmed active-board deletion), exposed via `POST /api/v1/agent/chat` (`status: 'completed' | 'needs_confirmation'`) and `POST /api/v1/agent/chat/resume` (`new Command({ resume: { confirmed } })` with cross-user thread ownership verification) behind `requireAuth`, `csrfProtection`, `aiComputeLimiter`, and `.strict()` Zod validation.
- [x] **Conversational Tactical Agent UI, Live Pitch Sync & Inline HITL Confirmation (`frontend/`):**
  - Added strictly typed CSRF-protected agent methods (`sendAgentMessage`, `resumeAgentAction`) in `frontend/src/api/services/agent.ts` and `frontend/src/types/agent.ts`.
  - Built `TacticalAgentContext` (`frontend/src/context/TacticalAgentContext.tsx`) and responsive collapsible right-side `TacticalAgentDrawer.tsx` (overlay `< 1280px`, docked rail `>= 1280px`) toggled from `AppHeader.tsx` with `--font-display` headings, multi-turn request locking, tool activity pills, football-only guardrail notices, and inline HITL **Confirm Delete** / **Cancel** cards.
  - Wired live pitch synchronization across `ScenarioBuilderPage.tsx`, `AnalysisPage.tsx`, `AnalysisDetailPage.tsx`, and `ScenarioDetailPage.tsx` so `boardMutated: true` automatically re-fetches and refreshes `TacticalPitch.tsx` without reloading the page.

---

## 4. Current Roadmap & Upcoming Work

- [ ] **🛡️ Dedicated Defense Analysis Visualizer (Coming Soon):** Visual defensive line overlays, dynamic offside line tracking, and Haramball transition diagrams.
- [ ] **Tracking Data Ingestion:** SkillCorner / StatsBomb tracking data format parsing.
- [ ] **Pitch Simulation:** Animated pass sequences and pressing movement replays.
- [ ] **Export Capabilities:** PDF tactical match report generation and PNG board exports.

---

## 5. Verification Commands

```bash
# Frontend linting & type checking (zero errors required)
cd frontend
npm run lint
npx tsc -b

# Frontend production build
npm run build

# Backend-2 type checking & test suite (133 tests across 16 test suites)
cd backend-2
npm run typecheck
npm test
npm run build
```
