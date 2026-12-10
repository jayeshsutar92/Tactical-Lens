---
name: secure-coding
description: Procedural runbook for AI code security auditing, vulnerability mitigation, and workspace guardrail enforcement.
---

# Secure Coding & Workspace Guardrails Skill

This skill provides step-by-step procedures, defensive patterns, and an audit checklist to prevent AI-generated vulnerabilities, enforce workspace guardrails, and maintain developer auditability across TacticalLens.

---

## 1. Overview & Operational Scope

AI agents routinely generate code that appears plausible, compiles cleanly, and passes basic unit tests while introducing silent security vulnerabilities. This skill operationalizes the rules defined in [`.agents/rules/security.md`](file:///d:/Personal%20Project/Tactical-Lens/.agents/rules/security.md) into a mandatory execution runbook.

### When to Execute This Skill
- Whenever writing or modifying API routes, controllers, services, database queries, or authentication mechanisms.
- Whenever integrating third-party APIs, external AI providers (Groq, HuggingFace), or database drivers.
- During code review or pre-merge audits to verify data flows and edge-case handling.

---

## 2. Phase-by-Phase Security Execution Runbook

### Phase 1: Pre-Implementation Threat Modeling & Context
Before writing or modifying any code:

1. **Map Data Entry Points:** Identify every external input source:
   - Request body (`req.body`)
   - Query string (`req.query`)
   - URL parameters (`req.params`)
   - HTTP headers (`Authorization`, `Cookie`, `X-Forwarded-For`)
   - External API or webhook responses
2. **Define Explicit "What NOT To Do" Boundaries:**
   - Explicitly forbid raw SQL concatenation or interpolation.
   - Forbid hardcoding fallback tokens, test passwords, or credentials.
   - Forbid returning unscrubbed database objects containing password hashes or internal metadata.
   - Forbid touching or modifying files in `backend/` (frozen reference).
3. **Identify Sensitive Data Flows:** Flag whether the feature touches credentials, authentication tokens, user PII, or internal system configurations.

---

### Phase 2: Implementation Guardrails & Secure Coding Patterns

#### 2.1 SQL Injection Prevention
Never concatenate or format user input into database queries. Use parameterized queries or ORM query builders exclusively.

- **Compliant TypeScript / Drizzle Pattern (`backend-2/`):**
  ```typescript
  import { eq, and } from 'drizzle-orm';
  import { db, scenarios } from '../db/index.js';

  // ✅ SECURE: Type-safe ORM query builder
  export async function getScenario(id: string) {
    const rows = await db
      .select()
      .from(scenarios)
      .where(eq(scenarios.id, id))
      .limit(1);
    return rows[0] ?? null;
  }
  ```

- **Compliant Raw SQL Pattern (Parameterized):**
  ```typescript
  // ✅ SECURE: Explicit parameter placeholders ($1, $2)
  const query = 'SELECT * FROM scenarios WHERE id = $1 AND status = $2';
  const result = await pool.query(query, [scenarioId, 'active']);
  ```

- **Prohibited Anti-Pattern:**
  ```typescript
  // ❌ VULNERABLE: Direct string interpolation into query
  const query = `SELECT * FROM scenarios WHERE title = '${title}'`;
  await pool.query(query);
  ```

#### 2.2 Secrets & Credential Protection
Never embed secrets in source files or output them in logs.

- **Compliant Pattern (`backend-2/src/config/env.ts`):**
  ```typescript
  import dotenv from 'dotenv';
  dotenv.config();

  export const config = {
    groqApiKey: process.env.GROQ_API_KEY || '',
    databaseUrl: process.env.DATABASE_URL || '',
    port: parseInt(process.env.PORT || '8000', 10),
  };

  // Fail fast at startup if critical secret is missing in production
  if (process.env.NODE_ENV === 'production' && !config.groqApiKey) {
    throw new Error('FATAL: GROQ_API_KEY environment variable is required in production');
  }
  ```

- **Prohibited Anti-Pattern:**
  ```typescript
  // ❌ VULNERABLE: Hardcoded credential or fallback API key
  const apiKey = process.env.GROQ_API_KEY || 'gsk_default_hardcoded_secret_token';
  console.log('Using database URL:', process.env.DATABASE_URL);
  ```

#### 2.3 Password Storage & Cryptographic Hashing
Store passwords exclusively using slow, memory-hard adaptive hashing algorithms.

- **Compliant Pattern (Argon2id or bcrypt):**
  ```typescript
  import bcrypt from 'bcrypt';

  const SALT_ROUNDS = 12; // Minimum cost factor of 12

  export async function hashPassword(plainText: string): Promise<string> {
    return bcrypt.hash(plainText, SALT_ROUNDS);
  }

  export async function verifyPassword(plainText: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plainText, hash);
  }
  ```

- **Prohibited Anti-Pattern:**
  ```typescript
  // ❌ VULNERABLE: Fast hash without salt or work factor
  import crypto from 'crypto';
  const weakHash = crypto.createHash('sha256').update(password).digest('hex');
  ```

#### 2.4 Strict Schema Validation & Sanitization
Validate all incoming data against strict schemas before passing it to business logic or database queries.

- **Compliant TypeScript Pattern with Zod (`backend-2/`):**
  ```typescript
  import { z } from 'zod';

  export const scenarioCreateSchema = z.object({
    title: z.string().min(3).max(255).trim(),
    match_phase: z.enum(['high_press', 'mid_block', 'low_block', 'counter_press', 'defensive_transition']),
    ball_position: z.object({
      x: z.number().min(0.0).max(105.0),
      y: z.number().min(0.0).max(68.0),
    }),
  }).strict(); // Rejects unexpected / injected fields
  ```

- **Compliant Python Pattern with Pydantic (`backend/` reference):**
  ```python
  from pydantic import BaseModel, Field, ConfigDict

  class ScenarioCreateSchema(BaseModel):
      model_config = ConfigDict(extra='forbid') # Rejects unrecognized parameters

      title: str = Field(min_length=3, max_length=255)
      match_phase: str
      ball_x: float = Field(ge=0.0, le=105.0)
      ball_y: float = Field(ge=0.0, le=68.0)
  ```

#### 2.5 Rate Limiting & DoS Throttling
Throttle requests to sensitive endpoints to prevent brute-force attacks and resource exhaustion.

- **Endpoints Requiring Rate Limiting:**
  1. Authentication endpoints (login, password reset, token generation).
  2. Heavy computational routes: `/api/v1/analysis` (Groq LLM calls) and `/api/v1/knowledge/seed` (vector embeddings).
- **Behavior:** Return HTTP `429 Too Many Requests` with a descriptive message and `Retry-After` header when the limit is breached.

#### 2.6 Least-Privilege Workspace Enforcement
- Confine all file modifications strictly to `frontend/` and `backend-2/`.
- Never modify, delete, or overwrite files inside `backend/` (frozen reference).
- Prevent broad filesystem sweeps (e.g., scanning `node_modules/` or searching `.git/`).

#### 2.7 Pre-Merge Verification, Information Leak Prevention & Error Sanitization
- Route all controller and middleware errors to a centralized error handler.
- In production, sanitize error responses to prevent leaking internal database schemas, table names, or file paths:
  ```typescript
  // ✅ SECURE: Centralized error response
  export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
    logger.error('Unhandled error occurred', { error: err });

    const isProduction = process.env.NODE_ENV === 'production';
    const message = isProduction ? 'An internal server error occurred.' : (err instanceof Error ? err.message : 'Unknown error');

    res.status(500).json({
      error: {
        message,
        code: 'INTERNAL_SERVER_ERROR',
      },
    });
  }
  ```

---

## 3. Pre-Merge Security Audit Checklist

Run through this 10-point checklist prior to declaring any coding task complete:

```text
[ ] 1. SQL INJECTION: Are all queries parameterized or executed via ORM query builders? Zero raw string concatenation?
[ ] 2. SECRETS: Are API keys, DB URLs, and tokens loaded strictly via environment variables? Zero hardcoded secrets?
[ ] 3. GITIGNORE: Are .env and sensitive environment files excluded from git tracking?
[ ] 4. PASSWORDS: Are passwords hashed using bcrypt (cost >= 12) or Argon2id with unique salts?
[ ] 5. INPUT VALIDATION: Are all request bodies, query params, and route params validated via strict Zod/Pydantic schemas?
[ ] 6. UNRECOGNIZED FIELDS: Are extra/unexpected payload fields stripped or rejected (.strict() / extra='forbid')?
[ ] 7. BOUNDS CHECKING: Are pitch coordinates (0-105m, 0-68m), squad numbers, and string lengths strictly constrained?
[ ] 8. ERROR LEAKAGE: Do production error handlers scrub raw stack traces, file paths, and database query text?
[ ] 9. WORKSPACE GUARDRAILS: Is the frozen reference backend/ completely untouched?
[ ] 10. TESTS & LINT: Does npm run lint pass with 0 errors and do automated negative/edge-case tests pass?
```

---

## 4. Verification Commands

### Frontend Verification
```bash
cd frontend
npm run lint
npx tsc --noEmit
npm run build
```

### Backend-2 Verification
```bash
cd backend-2
npm run typecheck
npm test
npm run build
```

---

## 5. Security Incident & Risk Tracking Format

When documenting an identified security vulnerability or mitigation, use this format:

```markdown
### Security Finding: [Title]
- **Severity:** [Critical | High | Medium | Low]
- **Affected Component:** [`frontend/src/...` or `backend-2/src/...`]
- **Vulnerability Description:** [Concise explanation of the flaw, e.g., unvalidated query parameter]
- **Risk Impact:** [Exploitation potential, e.g., unauthorized data access or DoS]
- **Implemented Mitigation:** [Exact fix applied, e.g., added Zod schema with boundary clamping]
- **Verification Test:** [Test file and assertion verifying the fix]
```
