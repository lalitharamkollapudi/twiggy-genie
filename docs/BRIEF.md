# Problem Statement Brief (`docs/BRIEF.md`)

> Placeholder — drop the full Twiggy Genie problem statement / PDF contents here so all requirements, evaluation intents, and grading criteria are tracked in the repo.

## Core Goal
Build **Twiggy Genie**, a smart AI assistant that helps users discover and order food safely (respecting dietary preferences, allergens, and budget constraints) and **places the order only after explicit user confirmation ("yes")**.

## Required Capabilities
- Authentication (signup/login/logout) with hashed passwords and signed session cookies
- User profile with dietary preference, allergens, delivery address, and per-order budget cap (INR)
- Restaurant & menu search backed by Neon Postgres + Drizzle ORM
- Server-side safety guardrails for diet, allergens, and budget
- Stateless MCP server at `/mcp` (`mcp-handler` v2 + MCP SDK v2) validated with Zod 4
- AI agent loop consuming `/mcp` via `@ai-sdk/mcp` with Gemini 3.5 Flash-Lite primary and Groq backup
- Streaming chat UI with live tool trace, cart panel, order status tracker, and Web Speech API voice input
- Automated Vitest tests and eval script (`scripts/evals.ts`)
- Deployed live link on Vercel
