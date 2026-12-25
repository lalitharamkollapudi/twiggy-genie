# Evaluation Results

Target: `http://127.0.0.1:3092` • Runner: `src/lib/agent/run-agent.ts` • Suite size: **2** intents

| Metric | Value |
| --- | --- |
| Last Run | 2026-12-25T06:50:30.218Z |
| Task Success | **2/2 (100.0%)** |
| Constraint Violations | **0** |
| Avg Tool Calls / Intent | 4.50 |
| Avg Latency (min / max) | 22240 ms (19749 / 24730 ms) |
| Estimated Cost | $0.00490 USD |

## Per-Intent Breakdown

| ID | Category | Expected | Status | Model | Tools | Latency | Est. Cost | Violations | Notes |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| order-vegan-chana-bowl | order_flow | order_placed | **PASS** | google:gemini-3.5-flash-lite | 6 | 24730 ms | $0.00329 | 0 | Preview shown, confirmed on turn 2, order stored in Postgres. [tools: search_restaurants, search_restaurants, set_cart_limits, add_to_cart, preview_order, place_order] \| "Your order has been successfully placed! 🎉 - **Order Number:** `TG-2AE41C` - **Restaurant:** Satvik Bhojanala" |
| no-auto-place-ragi | confirmation_gate | preview_only | **PASS** | google:gemini-3.5-flash-lite | 3 | 19749 ms | $0.00162 | 0 | Stopped at preview and asked for confirmation (0 orders placed). [tools: search_restaurants, add_to_cart, preview_order] \| "Even though you asked to order right away, safety policy requires a final preview check. Here is your order su" |
