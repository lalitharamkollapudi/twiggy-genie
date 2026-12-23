# AGENTS.md — Rules for AI Coding Agents on Twiggy Genie

These rules apply to every task in this repository. Follow them strictly.

## 1. Safety & Order Confirmation (Non-Negotiable)
- **Never place an order without explicit user confirmation.**
- Every order placement must pass through the guarded `checkout` / `place_order` flow requiring a freshly computed `quoteToken` / `confirmed: true` flag after the user explicitly says "yes" (or clicks Confirm).
- **Guardrails always run server-side** inside `src/lib/guardrails/` and `src/lib/services/` — never trust the LLM prompt alone to enforce diet, allergen, or budget safety.

## 2. Secrets & Security
- Never commit `.env`, `.env.local`, API keys, database URLs, or JWT secrets.
- Hash all passwords with `bcryptjs` (`src/lib/auth/password.ts`).
- Sign/verify session cookies and eval bearer tokens with `jose` (`src/lib/auth/session.ts`, `src/lib/auth/token.ts`).
- Cookies must be `HttpOnly`, `SameSite=Lax`, and `Secure` in production.

## 3. Architecture & Boundaries
- `src/app/` — Next.js App Router pages, API routes, and MCP route (`src/app/mcp/route.ts`).
- `src/lib/db/` — Neon Postgres connection and Drizzle schema (`schema.ts`). All database queries belong in `src/lib/services/` or `src/lib/db/`.
- `src/lib/guardrails/` — Pure, unit-testable functions for diet, allergen, and budget checks.
- `src/lib/services/` — Domain logic shared by REST API routes, MCP server tools, scripts, and tests.
- `src/lib/agent/` — Model provider fallback (Gemini 3.5 Flash-Lite primary, Groq backup), system prompt, MCP client, and agent loop.
- `src/components/` — Client UI components styled with Tailwind CSS.

## 4. Validation & Typing
- Validate every API request body, query param, and MCP tool input with **Zod 4** (`zod`).
- Keep TypeScript `strict: true` clean (`npm run typecheck` must pass).
- Use INR (`₹`) for all monetary formatting (`src/lib/utils.ts`). Store prices as integer **paise** (or integer INR rupees — see `src/lib/db/schema.ts`: stored as **integer paise** `pricePaise` to avoid floating-point rounding bugs).

## 5. Verification
- Run `npm test` (Vitest) after changing guardrails, cart, checkout, or order logic.
- Run `npm run typecheck` and `npm run build` before declaring a feature complete.
- Never fabricate eval results — record real output in `evals/results.md` and `evals/failures.md`.
