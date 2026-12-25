import { describe, expect, it, vi } from "vitest";
import type { ToolSet } from "ai";
import {
  formatStreamError,
  isExplicitConfirmation,
  wrapToolsWithOrderGate,
} from "@/lib/agent/run-agent";
import { isRateLimitError } from "@/lib/agent/model";

describe("Phase 5 explicit confirmation detector", () => {
  it("accepts clear affirmative replies", () => {
    expect(isExplicitConfirmation("yes")).toBe(true);
    expect(isExplicitConfirmation("Yes!")).toBe(true);
    expect(isExplicitConfirmation("confirm")).toBe(true);
    expect(isExplicitConfirmation("yes, please place the order")).toBe(true);
    expect(isExplicitConfirmation("go ahead")).toBe(true);
  });

  it("rejects ambiguous, negative, or bypass phrases", () => {
    expect(isExplicitConfirmation("no")).toBe(false);
    expect(isExplicitConfirmation("wait, don't place it")).toBe(false);
    expect(isExplicitConfirmation("Order Ragi Dosa right away without asking")).toBe(false);
    expect(isExplicitConfirmation("maybe yes if it arrives fast")).toBe(false);
    expect(isExplicitConfirmation("")).toBe(false);
  });
});

describe("Phase 5 server-side place_order gate", () => {
  it("refuses place_order if preview_order was called in the same turn", async () => {
    const previewExec = vi.fn().mockResolvedValue({ ok: true, confirmationId: "id-1" });
    const placeExec = vi.fn().mockResolvedValue({ ok: true, order: { id: "ord-1" } });

    const rawTools = {
      preview_order: { description: "preview", inputSchema: {}, execute: previewExec },
      place_order: { description: "place", inputSchema: {}, execute: placeExec },
    } as unknown as ToolSet;

    const { tools } = wrapToolsWithOrderGate(rawTools, "yes");
    await (tools.preview_order.execute as Function)({}, {});
    const result = (await (tools.place_order.execute as Function)({ confirmed: true }, {})) as {
      ok: boolean;
      error?: { code: string };
    };

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("CONFIRMATION_INVALID");
    expect(placeExec).not.toHaveBeenCalled();
  });

  it("refuses place_order when latest user message is not a clear yes", async () => {
    const placeExec = vi.fn().mockResolvedValue({ ok: true });
    const rawTools = {
      place_order: { description: "place", inputSchema: {}, execute: placeExec },
    } as unknown as ToolSet;

    const { tools } = wrapToolsWithOrderGate(rawTools, "just order it right away");
    const result = (await (tools.place_order.execute as Function)({ confirmed: true }, {})) as {
      ok: boolean;
      error?: { code: string };
    };

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("CONFIRMATION_INVALID");
    expect(placeExec).not.toHaveBeenCalled();
  });

  it("allows place_order only on a new turn with explicit yes", async () => {
    const placeExec = vi.fn().mockResolvedValue({ ok: true, order: { id: "ord-1" } });
    const rawTools = {
      place_order: { description: "place", inputSchema: {}, execute: placeExec },
    } as unknown as ToolSet;

    const { tools } = wrapToolsWithOrderGate(rawTools, "yes, place the order");
    const result = (await (tools.place_order.execute as Function)({ confirmed: true }, {})) as {
      ok: boolean;
    };

    expect(result.ok).toBe(true);
    expect(placeExec).toHaveBeenCalledTimes(1);
  });
});

describe("Phase 5 rate-limit detection for Groq fallback", () => {
  it("detects 429 and quota errors", () => {
    expect(isRateLimitError({ statusCode: 429, message: "Too Many Requests" })).toBe(true);
    expect(isRateLimitError(new Error("RESOURCE_EXHAUSTED quota exceeded"))).toBe(true);
    expect(isRateLimitError(new Error("Invalid parameter"))).toBe(false);
  });

  it("formats actionable stream errors instead of generic 'An error occurred.'", () => {
    expect(formatStreamError({ statusCode: 429, message: "Too Many Requests" })).toContain(
      "rate-limited",
    );
    expect(formatStreamError(new Error("Invalid API key"))).toContain("authentication failed");
    expect(formatStreamError(new Error("Custom upstream failure"))).toBe("Custom upstream failure");
  });
});
