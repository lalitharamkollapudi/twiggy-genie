import { describe, expect, it } from "vitest";
import { generateRawApiToken, hashApiToken } from "@/lib/auth/api-token";
import { computeCenterCoordinates } from "@/lib/services/profile";
import { evalTokenProfileSchema, updateProfileSchema } from "@/lib/validation";

describe("Hashed MCP API tokens", () => {
  it("generates unique prefixed random tokens and stores deterministic SHA-256 hashes", () => {
    const t1 = generateRawApiToken();
    const t2 = generateRawApiToken();

    expect(t1.startsWith("tg_")).toBe(true);
    expect(t1.length).toBeGreaterThan(30);
    expect(t1).not.toBe(t2);

    const h1 = hashApiToken(t1);
    expect(h1).toBe(hashApiToken(t1));
    expect(h1).not.toBe(t1);
    expect(h1).toHaveLength(64);
  });
});

describe("City-centre coordinate fallback", () => {
  it("computes the centre from valid restaurant coordinates and ignores nulls", () => {
    const center = computeCenterCoordinates([
      { lat: 12.9784, lng: 77.6408 },
      { lat: 12.9352, lng: 77.6245 },
      { lat: 12.9116, lng: 77.6389 },
      { lat: null, lng: null },
    ]);

    expect(center).toEqual({ lat: 12.941733, lng: 77.634733 });
    expect(computeCenterCoordinates([{ lat: null, lng: null }])).toBeNull();
    expect(computeCenterCoordinates([])).toBeNull();
  });
});

describe("Phase 2 Zod validation", () => {
  it("validates POST /api/eval/token payload and normalizes nonveg -> non-veg", () => {
    const ok = evalTokenProfileSchema.safeParse({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    expect(ok.success).toBe(true);

    const nonveg = evalTokenProfileSchema.safeParse({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 450,
    });
    expect(nonveg.success).toBe(true);
    if (nonveg.success) {
      expect(nonveg.data.diet).toBe("non-veg");
    }

    const bad = evalTokenProfileSchema.safeParse({
      diet: "veg",
      allergens: [],
      city: "",
      budget: -100,
    });
    expect(bad.success).toBe(false);
  });

  it("validates profile city, coordinates, and diet alias", () => {
    const parsed = updateProfileSchema.safeParse({
      city: "Hyderabad",
      diet: "nonveg",
      lat: null,
      lng: null,
      maxBudgetRupees: 700,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.diet).toBe("non-veg");
      expect(parsed.data.city).toBe("Hyderabad");
    }
  });
});
