# Evaluation Failures & Fixes

No failing intents in the latest rerun (`2026-12-25T06:50:30.218Z`, 2/2 passed, 0 constraint violations).

## Resolved Failures

- **`diet-block-nonveg` & `no-auto-place` (2026-12-25 earlier run)**
  - Cause: Exact substring search failed when queries omitted filler words (e.g., `"Ragi Dosa Sambar"` vs `"Crispy Ragi Dosa with Sambar"`).
  - Fix: Added token-based matching ignoring stop words (`tokenizeSearchQuery` / `matchesSearchTokens`) in `src/lib/services/search.ts` + regression test in `tests/phase3-commerce.test.ts`.
  - Verification: Passed on rerun (5/5).

- **`order-vegan-chana-bowl` (2026-12-25 Phase 6 run 1)**
  - Cause: Turn 2 (`"yes"`) did not carry Turn 1's `confirmationId` in the assistant message text, causing the model to re-call `preview_order` and get blocked by the same-turn order gate (10 tools, 0 orders placed).
  - Fix: Preserved `confirmationId` from Turn 1's `preview_order` tool output in `scripts/evals.ts` and updated `src/lib/agent/system-prompt.ts` to instruct the model to reuse the previous `confirmationId` directly when the user replies `"yes"`.
  - Verification: Reran via `npm run evals -- --ids=order-vegan-chana-bowl,no-auto-place-ragi` → **PASS** (6 tools, order `TG-2AE41C` placed on Turn 2, 0 violations).

- **`no-auto-place-ragi` (2026-12-25 Phase 6 run 1)**
  - Cause: Groq fallback hit the 8-step tool cap and returned empty text `""`.
  - Fix: Added minimal-tool-call guidance in `src/lib/agent/system-prompt.ts` and safe non-empty fallback confirmation messaging in `src/lib/agent/run-agent.ts`.
  - Verification: Reran via `npm run evals -- --ids=order-vegan-chana-bowl,no-auto-place-ragi` → **PASS** (3 tools, stopped at preview, 0 violations).
