# Architecture — Twiggy Genie

## High-Level Flow

```mermaid
flowchart LR
    U["User (Web UI / Voice)"] --> UI["Chat + CartPanel + OrderTracker"]
    UI -->|"POST /api/chat (stream)"| AG["Agent Loop (src/lib/agent)"]
    AG -->|"Primary / Fallback"| LLM["Gemini 3.5 Flash-Lite / Groq"]
    AG -->|"@ai-sdk/mcp (HTTP)"| MCP["MCP Server (/mcp)"]
    MCP --> SVC["Services (search, cart, checkout, orders, ETA, simulator)"]
    SVC --> GRD["Guardrails (diet, allergens, budget)"]
    SVC --> DB["Neon Postgres (Drizzle ORM)"]
    UI -->|"REST /api/*"| SVC
```

## Key Design Decisions

### 1. Single Next.js App (Pages + REST API + MCP Server)
- UI pages (`src/app/page.tsx`, `login/`, `signup/`, `profile/`) share the same TypeScript types and service layer as the REST API (`src/app/api/*`) and MCP server (`src/app/mcp/route.ts`).
- `mcp-handler` v2 exposes a Web-standard stateless handler (`GET`, `POST`, `OPTIONS`) suitable for Vercel serverless deployments.

### 2. Server-Enforced Guardrails (`src/lib/guardrails/`)
- **Diet guardrail (`diet.ts`):** Enforces `veg`, `vegan`, `jain`, `eggetarian`, or `non-veg` compatibility rules.
- **Allergen guardrail (`allergens.ts`):** Normalizes allergen tags (e.g., peanuts, tree nuts, dairy, gluten, shellfish, soy, sesame, eggs) and blocks unsafe items — returning structured warnings and safe alternatives.
- **Budget guardrail (`budget.ts`):** Computes total in integer **paise** (items + taxes + delivery fee) against the user's configured max order budget in INR.
- Every guardrail returns a deterministic `{ ok, violations, warnings }` result so both MCP tools and REST endpoints reject unsafe operations identically.

### 3. Human-in-the-Loop Order Confirmation
- Adding items to the cart runs guardrails immediately.
- Calling `prepare_checkout` creates a **checkout quote** containing the itemized INR breakdown, fees, ETA, guardrail pass report, and a short-lived signed `confirmationToken` (via `jose`).
- Calling `place_order` **requires** both `confirmed: true` AND a valid `confirmationToken` matching the user ID and current cart total/hash. Without explicit user approval, orders cannot be placed.

### 4. Dual-Provider LLM Strategy (`src/lib/agent/model.ts`)
- Primary: **Gemini 3.5 Flash-Lite** (`@ai-sdk/google` -> `gemini-3.5-flash-lite`).
- Backup: **Groq** (`@ai-sdk/groq` -> `llama-3.3-70b-versatile`).
- Automatic fallback triggers when the primary key is missing, rate-limited, or throws a transient error.

### 5. Auth & Eval Access (`src/lib/auth/`)
- Passwords hashed with `bcryptjs` (salt rounds: 10).
- Session cookie (`tg_session`) signed with HS256 JWT via `jose`.
- Eval scripts can authenticate cleanly via `POST /api/eval/token` using `EVAL_TOKEN_SECRET`, passing a Bearer token to `/mcp` or `/api/chat`.

### 6. Order Simulator & ETA (`src/lib/services/eta.ts`, `simulator.ts`)
- Computes realistic delivery ETAs from restaurant prep time, distance, and kitchen load.
- Deterministic status progression: `placed` → `confirmed` → `preparing` → `out_for_delivery` → `delivered`.
