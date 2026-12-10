# AI Code Security Rules & Workspace Guardrails

> **TacticalLens Security Standard**  
> Mandatory security rules, defensive coding practices, and workspace guardrails governing all AI agent workflows and developer contributions.

---

## 1. Core Principles

### Principle 1: Context Over Syntax
AI models trained on massive public repositories frequently generate syntactically valid code that is fundamentally insecure. When prompted with generic instructions (e.g., *"create a database lookup"* or *"implement a user login endpoint"*), models optimize for conciseness and surface-level correctness, routinely omitting input sanitization, error boundaries, rate limits, and authorization checks.

**The Rule:** Every implementation instruction given to or produced by an AI agent must supply explicit security context, defined edge-case constraints, and clear **"what NOT to do"** boundaries. Never accept generic boilerplate without auditing its defensive posture.

### Principle 2: Preventing "Almost Correct" Vulnerable Code (Zero-Trust AI Output)
The most insidious security failures in AI-assisted development are "almost correct" snippets—code that compiles cleanly, runs fast, and passes superficial happy-path tests, yet harbors critical silent vulnerabilities:
- Unescaped string concatenation inside database queries.
- Plain-text password persistence or fast, unsalted hash algorithms.
- Permissive validation schemas that accept unverified properties (mass-assignment/prototype pollution).
- Accidental leakage of API keys, database connection strings, or internal stack traces in client responses or server logs.

**The Rule:** Treat all AI-generated code as **untrusted input**. Every line of code modifying data persistence, authentication, external integrations, or network communication must be verified against this security standard before merge or execution.

### Principle 3: Developer Accountability & Auditability
Code must be structured and documented transparently so that any engineer or auditor can review it as a senior engineer reviewing a junior developer's Pull Request.

**The Rule:** For every feature or bug fix involving data processing, agents must trace and document:
1. **Entry:** Where external data enters the system (`req.body`, `req.query`, `req.params`, HTTP headers, file uploads, webhooks).
2. **Validation:** Where data is validated, clamped, and sanitized against strict schemas before being used by business logic.
3. **Persistence & Processing:** How data is transformed, queried, or persisted using safe abstractions.
4. **Exit:** What payload leaves the boundary, guaranteeing that sensitive fields (hashes, credentials, internal IDs, stack traces) are scrubbed.
5. **Failure Paths:** How the system behaves when given malformed, hostile, or oversized payloads.

### Principle 4: Persistent Boundaries & Workspace Guardrails
AI coding agents possess powerful tool capabilities (filesystem read/write, terminal execution, database queries). Unconstrained agents can inadvertently corrupt reference files, overwrite configuration, or leak secrets.

**The Rule:** Workspace boundaries must be strictly enforced:
- **Frozen Reference Code:** The `backend/` directory is a preserved behavioral and architectural reference. It must **NEVER** be modified, overwritten, or deleted by any agent.
- **Sensitive Environments:** `.env` files, `.git/` metadata, private keys, and authorization stores are off-limits for automatic directory traversal, automated modification, or log exposure.
- **Security Tracking:** Any newly discovered security debt or architectural risk must be explicitly logged and tracked with clear mitigations.

---

## 2. Mandatory Security Rules

### Rule 1: SQL Injection (SQLi) Prevention
Direct string concatenation, string template literals, or raw interpolation of user-supplied input into database queries is strictly forbidden across all languages and frameworks.

- **Parameterized Queries:** When writing SQL queries, always use parameterized query placeholders (`$1, $2, ...` in PostgreSQL / `node-postgres`).
- **ORM & Query Builders:** Use type-safe query builders (Drizzle ORM in `backend-2/`, SQLAlchemy / Prisma). Leverage native schema filter methods (`eq()`, `and()`, `ilike()`, `sql.param()`) rather than constructing raw query strings.
- **Prohibited Patterns:**
  ```typescript
  // ❌ FORBIDDEN: Raw string interpolation (SQL Injection vulnerability)
  const query = `SELECT * FROM scenarios WHERE title = '${userInput}'`;
  await db.execute(sql.raw(`SELECT * FROM scenarios WHERE id = '${req.params.id}'`));
  ```
- **Mandatory Pattern:**
  ```typescript
  // ✅ SECURE: Type-safe ORM query builder with parameterized values
  const result = await db
    .select()
    .from(scenarios)
    .where(eq(scenarios.id, req.params.id))
    .limit(1);

  // ✅ SECURE: Explicit parameterized SQL tagged template
  const result = await db.execute(sql`SELECT * FROM scenarios WHERE id = ${req.params.id}`);
  ```

---

### Rule 2: Secrets & API Key Protection
No secret, credential, token, or private key may ever be stored in source code, committed to version control, or printed to logs.

- **Environment-Driven Configuration:** All credentials (database URLs, `GROQ_API_KEY`, session secrets, JWT signing keys) must be loaded exclusively through environment variables.
- **Centralized Config Modules:** Access `process.env` (Node.js) or `os.environ` / `BaseSettings` (Python) through a centralized, validated configuration module (e.g., `backend-2/src/config/env.ts`).
- **Version Control Exclusions:** Every `.env` file (`.env`, `.env.local`, `.env.production`) must be covered by `.gitignore`. Keep `.env.example` sanitized with dummy placeholder values.
- **Safe Boot-Time Failure:** If a required secret is missing in an environment where it is needed, fail fast at startup with a descriptive configuration error. Do not fail silently or fall back to an insecure default key.
- **Zero-Secret Logging:** Never print, `console.log`, or log environment objects, connection strings, or authorization headers.
  ```typescript
  // ❌ FORBIDDEN: Logging credentials or full environment
  console.log('App environment:', process.env);
  logger.error(`Database connection failed with URL: ${DATABASE_URL}`);

  // ✅ SECURE: Sanitize log output
  logger.error('Database connection failed', { host: parsedConfig.host, port: parsedConfig.port });
  ```

---

### Rule 3: Password Storage & Cryptographic Hashing
Plain-text passwords or weak hashing algorithms are completely unacceptable under any circumstance.

- **Prohibited Hashes:** Never use MD5, SHA-1, SHA-256, or SHA-512 for password storage. These algorithms are designed for speed and are vulnerable to GPU-accelerated brute-force and rainbow-table attacks.
- **Mandatory Algorithms:** Passwords must be hashed using slow, memory-hard adaptive algorithms:
  - **Argon2id** (recommended default)
  - **bcrypt** (with a minimum work factor / cost of `12`)
- **Salting & Timing Attacks:** Hashing algorithms must use unique, cryptographically secure random salts for every password. Password comparison must always use constant-time comparison functions to prevent side-channel timing attacks.
  ```typescript
  // ❌ FORBIDDEN: Fast cryptographic hash
  const hash = crypto.createHash('sha256').update(password).digest('hex');

  // ✅ SECURE: Adaptive memory-hard bcrypt hashing
  import bcrypt from 'bcrypt';
  const hashedPassword = await bcrypt.hash(password, 12);
  const isValid = await bcrypt.compare(candidatePassword, hashedPassword);
  ```

---

### Rule 4: Strict Input Validation & Boundary Sanitization
All external data arriving at an API boundary is hostile until validated against an explicit schema contract.

- **Validation at Boundary:** Validate request bodies (`req.body`), query parameters (`req.query`), and route parameters (`req.params`) using strict runtime validation schemas before passing data to services or database models:
  - **TypeScript / Node.js:** Use **Zod** schemas.
  - **Python:** Use **Pydantic** models.
- **Reject or Strip Extra Properties:** Configure schemas to reject or automatically strip unexpected fields to prevent Mass Assignment and Prototype Pollution vulnerabilities.
- **Domain Bounds Checking:** Enforce tight domain constraints:
  - Pitch coordinates: $0 \le x \le 105.0$, $0 \le y \le 68.0$, $0 \le z \le 30.0$.
  - Squad numbers: $1 \le \text{number} \le 99$.
  - Strings: explicitly constrain `min()` and `max()` lengths to prevent buffer exhaustion and database overflow.
  - Formations & match phases: constrain to strict enums.
- **Prohibited Pattern:**
  ```typescript
  // ❌ FORBIDDEN: Blindly spreading unvalidated request body into database
  await db.insert(scenarios).values(req.body);
  ```
- **Mandatory Pattern:**
  ```typescript
  // ✅ SECURE: Validate input through Zod middleware before controller
  export const scenarioCreateSchema = z.object({
    title: z.string().min(3).max(255),
    match_phase: z.enum(['high_press', 'mid_block', 'low_block', 'counter_press', 'defensive_transition']),
    ball_position: z.object({
      x: z.number().min(0).max(105),
      y: z.number().min(0).max(68),
    }),
  }).strict();
  ```

---

### Rule 5: Rate Limiting & Brute-Force Protection
Exposed HTTP endpoints must be protected against denial-of-service (DoS), brute-force attacks, and quota exhaustion.

- **Authentication Endpoints:** Enforce strict rate limiting (e.g., maximum 5 failed attempts per 15-minute window per IP) on login, password reset, and token exchange routes. Return HTTP `429 Too Many Requests` with a clear `Retry-After` header.
- **Resource-Heavy AI & Analysis Routes:** Endpoints that trigger LLM inference (e.g., Groq `llama-3.3-70b-versatile`), embedding vector calculations, or vector similarity searches (such as `/api/v1/analysis` and `/api/v1/knowledge/seed`) must implement rate limiting to prevent API budget depletion and server CPU saturation.
- **Progressive Delay & Lockout:** Use progressive delays (exponential backoff) or temporary account lockouts after consecutive authentication failures to thwart automated credential-stuffing tools.

---

### Rule 6: Least-Privilege Access & Workspace Guardrails
Autonomous tools and agent sidecars must operate strictly within the boundaries of least privilege.

- **Directory Confinement:**
  - Active Development: Confined to `frontend/` and `backend-2/`.
  - Preserved Reference: `backend/` is frozen; no write, delete, or modify actions are permitted.
  - System Folders: No access to OS root, user profiles, or directories outside `Tactical-Lens/`.
- **Prohibited Tool Commands:**
  - Destructive filesystem commands (`rm -rf /`, `rmdir /s /q .git`, disk partitioning, formatting).
  - Global package installation altering the host environment without user permission.
  - Bypassing sandbox security checks or reading private developer credentials.
- **Database Privilege Separation:** Production database connection strings must utilize an application-specific user with permissions restricted to `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on application tables. Superuser roles (e.g., `postgres`) must never be used in production runtime environments.

---

### Rule 7: Pre-Merge Verification, Information Leak Prevention & Edge-Case Testing
Before declaring any task or Pull Request complete, developers and AI agents must verify that failure modes and edge cases are safely handled.

- **Centralized Error Handling:** All asynchronous operations and route handlers must route errors to a centralized error middleware.
- **Prevent Information Leaks:**
  - In production (`NODE_ENV === 'production'`), error responses returned to clients must **never** include raw stack traces, database schema details, SQL statements, or file paths.
  - Return standardized, generic JSON error envelopes (`{ "error": { "message": "...", "code": "..." } }`).
- **Comprehensive Negative Testing:** Write automated tests that explicitly verify failure modes:
  - Providing missing, malformed, or hostile inputs (expecting HTTP `400` or `422`).
  - Accessing non-existent resources (expecting HTTP `404`).
  - Querying endpoints when external dependencies (e.g., Groq AI API or PostgreSQL vector store) are degraded or offline (verifying fallback behavior).
  - Exceeding boundary constraints (e.g., negative coordinates or coordinates beyond 105×68m).

---

## 3. Security Audit Checklist

Before submitting code for review or marking any coding task complete, run through this checklist:

| Check | Requirement | Verified? |
| :--- | :--- | :---: |
| **SQLi Prevention** | All SQL queries use parameterized arguments or ORM methods. Zero string concatenation. | [ ] |
| **Secrets Protection** | Zero hardcoded API keys, passwords, or connection strings. `.env` is gitignored. | [ ] |
| **Input Validation** | All request inputs (body, query, params) are validated via strict Zod/Pydantic schemas. | [ ] |
| **Password Security** | Passwords are authenticated and stored exclusively via bcrypt (cost $\ge 12$) or Argon2id. | [ ] |
| **Rate Limiting** | Authentication and heavy AI/vector routes are protected by rate-limiting middleware. | [ ] |
| **Workspace Guardrails** | Frozen `backend/` is untouched. Operations are confined strictly to `frontend/` and `backend-2/`. | [ ] |
| **Error Sanitization** | Error responses scrub internal stack traces, DB errors, and sensitive paths in non-dev modes. | [ ] |
| **Negative Tests** | Edge cases, malformed payloads, and dependency failures have passing test coverage. | [ ] |
| **Lint & Type Safety** | Zero ESLint errors (`npm run lint`), TypeScript passes cleanly (`tsc --noEmit`). | [ ] |

---

## 4. Security Incident & Vulnerability Reporting

If a vulnerability, exposed secret, or architectural flaw is detected during development:
1. **Immediate Quarantine:** Stop execution and do not commit or push the affected files.
2. **Rotate Credentials:** If any real API key or credential was exposed, invalidate and rotate it immediately in the external provider dashboard.
3. **Remediate Root Cause:** Implement the appropriate defense pattern from this document.
4. **Log the Finding:** Document the finding in the task audit log detailing the vulnerability, impacted components, and verification test.
