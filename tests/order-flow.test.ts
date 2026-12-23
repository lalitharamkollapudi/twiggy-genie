import { describe, expect, it } from "vitest";
import { signConfirmationToken, verifyConfirmationToken } from "@/lib/auth/token";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { calculateCartPricing, computeCartFingerprint } from "@/lib/services/cart";
import { estimateDeliveryEta } from "@/lib/services/eta";
import { canCancelOrder, getNextOrderStatus } from "@/lib/services/simulator";
import { placeOrderSchema } from "@/lib/validation";

describe("Cart pricing & fingerprint", () => {
  it("computes GST (5%) and delivery fee in integer paise", () => {
    const pricing = calculateCartPricing(20000, 3000); // ₹200 + ₹30 fee
    expect(pricing.taxPaise).toBe(1000); // ₹10 GST
    expect(pricing.totalPaise).toBe(24000); // ₹240 total
  });

  it("returns zero totals for an empty cart", () => {
    expect(calculateCartPricing(0, 3500)).toEqual({
      subtotalPaise: 0,
      taxPaise: 0,
      deliveryFeePaise: 0,
      totalPaise: 0,
    });
  });

  it("produces stable order-independent cart fingerprints", () => {
    const fpA = computeCartFingerprint(
      "r1",
      [
        { menuItemId: "a", quantity: 1, unitPricePaise: 10000 },
        { menuItemId: "b", quantity: 2, unitPricePaise: 5000 },
      ],
      20000,
    );
    const fpB = computeCartFingerprint(
      "r1",
      [
        { menuItemId: "b", quantity: 2, unitPricePaise: 5000 },
        { menuItemId: "a", quantity: 1, unitPricePaise: 10000 },
      ],
      20000,
    );
    expect(fpA).toBe(fpB);
  });
});

describe("Order confirmation enforcement", () => {
  it("rejects placeOrderSchema unless confirmed is literally true", () => {
    const rejected = placeOrderSchema.safeParse({
      confirmed: false,
      confirmationToken: "valid-looking-token-123",
    });
    expect(rejected.success).toBe(false);

    const accepted = placeOrderSchema.safeParse({
      confirmed: true,
      confirmationToken: "valid-looking-token-123",
    });
    expect(accepted.success).toBe(true);
  });

  it("signs and verifies confirmation tokens accurately", async () => {
    const token = await signConfirmationToken({
      userId: "user-123",
      cartFingerprint: "abc123",
      totalPaise: 24000,
      restaurantId: "rest-1",
    });
    const verified = await verifyConfirmationToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.userId).toBe("user-123");
    expect(verified?.totalPaise).toBe(24000);

    const invalid = await verifyConfirmationToken("tampered.token.value");
    expect(invalid).toBeNull();
  });
});

describe("ETA & order simulator", () => {
  it("calculates realistic delivery ETA from prep, distance, and load", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const eta = estimateDeliveryEta(
      { avgPrepMinutes: 20, distanceKm: 2, kitchenLoad: 1.0, itemCount: 2 },
      now,
    );
    expect(eta.prepMinutes).toBe(20);
    expect(eta.travelMinutes).toBe(15);
    expect(eta.totalMinutes).toBe(35);
    expect(eta.estimatedDeliveryAt.getTime()).toBe(now.getTime() + 35 * 60_000);
  });

  it("advances statuses deterministically and restricts cancellation after prep", () => {
    expect(getNextOrderStatus("placed")).toBe("confirmed");
    expect(getNextOrderStatus("confirmed")).toBe("preparing");
    expect(getNextOrderStatus("preparing")).toBe("out_for_delivery");
    expect(getNextOrderStatus("out_for_delivery")).toBe("delivered");
    expect(getNextOrderStatus("delivered")).toBeNull();

    expect(canCancelOrder("placed")).toBe(true);
    expect(canCancelOrder("confirmed")).toBe(true);
    expect(canCancelOrder("preparing")).toBe(false);
    expect(canCancelOrder("delivered")).toBe(false);
  });
});

describe("Password hashing", () => {
  it("hashes and verifies passwords with bcryptjs", async () => {
    const hash = await hashPassword("SafeOrder2026!");
    expect(hash).not.toBe("SafeOrder2026!");
    expect(await verifyPassword("SafeOrder2026!", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);
  });
});
