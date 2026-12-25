# Twiggy Genie 🧞🍽️

A smart AI food-ordering assistant built with **Next.js + TypeScript**, **Neon Postgres + Drizzle**, **MCP Server (`mcp-handler` v2 + MCP SDK v2)**, **Vercel AI SDK**, **Gemini 3.5 Flash-Lite** (with **Groq** fallback), **Zod 4**, **bcryptjs + jose**, **Vitest**, and the **Web Speech API**.

Twiggy Genie helps you discover meals safely, strictly checks your **dietary preference**, **allergens**, and **budget** server-side, builds a cart, shows a clear confirmation summary, and **places the order only after you explicitly say yes**.

## Tech Stack

| Technology | Role | Where |
| --- | --- | --- |
| Next.js + TypeScript | Pages, REST API, and MCP server in one app | `src/app` |
| Tailwind CSS v4 | Styling and responsive UI | `src/components`, `src/app/globals.css` |
| Neon Postgres + Drizzle | Database schema and typed queries | `src/lib/db` |
| Zod 4 | Request and MCP tool schema validation | API routes & `src/app/mcp` |
| `mcp-handler` 2 + MCP SDK 2 | Stateless HTTP MCP server | `src/app/mcp/route.ts` |
| AI SDK (`ai`, `@ai-sdk/mcp`, `@ai-sdk/react`) | Agent loop, MCP client, streaming chat UI | `src/lib/agent`, `src/components/Chat.tsx` |
| Gemini 3.5 Flash-Lite + Groq | Primary and backup LLMs | `src/lib/agent/model.ts` |
| `bcryptjs` + `jose` | Password hashing, session cookies, eval tokens | `src/lib/auth` |
| Vitest | Guardrail and order-flow unit tests | `tests/` |
| Web Speech API | Voice input bonus | `src/components/Chat.tsx` |
| Vercel | Hosting | Production deployment |

## Project Structure

```text
twiggy-genie/
├── AGENTS.md              # Rules AI coding agents follow
├── README.md
├── ARCHITECTURE.md
├── .env.example           # Copy to .env.local (never commit secrets)
├── docs/BRIEF.md          # Drop the full problem statement here
├── data/                  # Drop the unzipped dataset here
├── scripts/
│   ├── seed.ts            # Loads dataset into Neon Postgres
│   └── evals.ts           # Runs sample intents against the agent/MCP
├── evals/
│   ├── results.md         # Evaluation run results
│   └── failures.md        # Failure log & analysis
├── tests/                 # Vitest guardrail & order-flow tests
└── src/
    ├── app/
    │   ├── page.tsx       # Chat + live cart & order tracker panel
    │   ├── login/         # Login page
    │   ├── signup/        # Signup page
    │   ├── profile/       # Dietary preferences, allergens, budget cap
    │   ├── mcp/route.ts   # Stateless MCP server (mcp-handler v2)
    │   └── api/           # auth, eval/token, restaurants, cart, orders, chat
    ├── components/        # Chat, ToolTrace, CartPanel, OrderTracker, Navbar
    └── lib/
        ├── db/            # Drizzle schema + Neon connection
        ├── auth/          # passwords, cookies, bearer tokens
        ├── services/      # search, cart, checkout, orders, ETA, simulator
        ├── guardrails/    # diet, allergens, budget
        └── agent/         # model fallback, system prompt, agent loop
```

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in:
   - `DATABASE_URL` (Neon Postgres connection string)
   - `AUTH_SECRET` (32+ char random string)
   - `GOOGLE_GENERATIVE_AI_API_KEY` (Gemini 3.5 Flash-Lite primary API key)
   - `GROQ_API_KEY` (Groq `openai/gpt-oss-120b` backup API key)
   - `SIM_SPEED` *(optional, defaults to `1`; raise e.g. `10` to speed up timestamp-based order status simulation)*

3. **Push database schema & seed data:**
   ```bash
   npm run db:push
   npm run db:seed
   ```
   *(Drop your unzipped dataset into `data/` and update `scripts/seed.ts` mapping if its column names differ.)*

4. **Run the dev server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

5. **Run tests & checks:**
   ```bash
   npm test
   npm run typecheck
   npm run build
   ```

6. **Run evals:**
   ```bash
   npm run evals
   ```

## Safety Guarantee

Ordering is protected by **two layers**:
1. **Prompt-level & agent-code gate:** The agent always summarizes items, allergens, diet match, delivery ETA, and final INR total via `preview_order` and waits for an explicit `"yes"` in a **new** user message. `src/lib/agent/run-agent.ts` refuses `place_order` in the same turn as `preview_order` or if the latest user message is not a clear confirmation.
2. **Server-side guardrails & single-use confirmation ID:** Cart, `previewOrder`, and `placeOrder` enforce diet, allergen (with Indian ingredient aliases), budget (stricter of profile vs. cart limit), closed-restaurant, and ETA checks server-side. `placeOrder` consumes the `confirmations` ID atomically with a single conditional `UPDATE` so expired, reused, changed-cart, or another user's IDs always fail.

## Evaluation Summary

<!-- EVAL_SUMMARY_START -->
| Metric | Value |
| --- | --- |
| Last Run | 2026-12-25T06:50:30.218Z |
| Task Success | **2/2 (100.0%)** |
| Constraint Violations | **0** |
| Avg Tool Calls / Intent | 4.50 |
| Avg Latency (min / max) | 22240 ms (19749 / 24730 ms) |
| Estimated Cost | $0.00490 USD |
<!-- EVAL_SUMMARY_END -->
