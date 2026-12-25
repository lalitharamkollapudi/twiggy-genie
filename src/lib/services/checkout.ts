import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { cartItems, carts, confirmations, getDb, orderEvents, orderItems, orders } from "@/lib/db";
import type { GuardrailResult } from "@/lib/guardrails";
import { getCart, type CartView } from "./cart";
import { getStatusMessage } from "./simulator";

export const CONFIRMATION_TTL_SECONDS = 600; // 10 minutes

export interface ConfirmationRecordLike {
  id: string;
  userId: string;
  restaurantId: string;
  cartFingerprint: string;
  totalPaise: number;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface ConfirmationValidationResult {
  ok: boolean;
  reason?:
    | "not_found"
    | "wrong_user"
    | "already_used"
    | "expired"
    | "cart_changed";
  error?: string;
}

export function validateConfirmationRecord(
  record: ConfirmationRecordLike | null,
  expected: {
    userId: string;
    restaurantId: string;
    cartFingerprint: string;
    totalPaise: number;
  },
  now = new Date(),
): ConfirmationValidationResult {
  if (!record) {
    return {
      ok: false,
      reason: "not_found",
      error: "Confirmation ID not found. Please preview your order again.",
    };
  }
  if (record.userId !== expected.userId) {
    return {
      ok: false,
      reason: "wrong_user",
      error: "This confirmation ID belongs to another user.",
    };
  }
  if (record.usedAt !== null) {
    return {
      ok: false,
      reason: "already_used",
      error: "This confirmation ID has already been used. Please preview your order again.",
    };
  }
  if (record.expiresAt.getTime() <= now.getTime()) {
    return {
      ok: false,
      reason: "expired",
      error: "This confirmation ID has expired. Please preview your order again.",
    };
  }
  if (
    record.cartFingerprint !== expected.cartFingerprint ||
    record.totalPaise !== expected.totalPaise ||
    record.restaurantId !== expected.restaurantId
  ) {
    return {
      ok: false,
      reason: "cart_changed",
      error: "Your cart changed since the order preview was generated. Please preview again.",
    };
  }
  return { ok: true };
}

export interface CheckoutQuote {
  ok: boolean;
  error?: string;
  cart: CartView;
  guardrails: GuardrailResult;
  confirmationId?: string;
  /** Alias of confirmationId for backwards compatibility with existing UI/MCP callers. */
  confirmationToken?: string;
  expiresInSeconds?: number;
  summary?: {
    restaurantName: string;
    itemCount: number;
    subtotalPaise: number;
    taxPaise: number;
    deliveryFeePaise: number;
    totalPaise: number;
    estimatedMinutes: number;
    deliveryAddress: string;
  };
}

export async function previewOrder(
  userId: string,
  options?: { deliveryAddress?: string; instructions?: string },
): Promise<CheckoutQuote> {
  const db = getDb();
  const cart = await getCart(userId);

  if (cart.items.length === 0 || !cart.restaurant) {
    return {
      ok: false,
      error: "Your cart is empty. Add at least one safe item before checking out.",
      cart,
      guardrails: cart.guardrails,
    };
  }

  const address = (options?.deliveryAddress ?? cart.deliveryAddress).trim();
  const instructions = (options?.instructions ?? cart.instructions).trim();

  if (options?.deliveryAddress !== undefined || options?.instructions !== undefined) {
    await db
      .update(carts)
      .set({
        deliveryAddress: address,
        instructions,
        updatedAt: new Date(),
      })
      .where(and(eq(carts.id, cart.cartId), eq(carts.userId, userId)));
  }

  if (!cart.guardrails.ok) {
    return {
      ok: false,
      error:
        "Checkout blocked by safety guardrails: " +
        cart.guardrails.violations.map((v) => v.reason).join(" "),
      cart: { ...cart, deliveryAddress: address, instructions },
      guardrails: cart.guardrails,
    };
  }

  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_SECONDS * 1000);
  const [confirmation] = await db
    .insert(confirmations)
    .values({
      userId,
      restaurantId: cart.restaurant.id,
      cartFingerprint: cart.fingerprint,
      totalPaise: cart.pricing.totalPaise,
      expiresAt,
    })
    .returning();

  return {
    ok: true,
    cart: { ...cart, deliveryAddress: address, instructions },
    guardrails: cart.guardrails,
    confirmationId: confirmation.id,
    confirmationToken: confirmation.id,
    expiresInSeconds: CONFIRMATION_TTL_SECONDS,
    summary: {
      restaurantName: cart.restaurant.name,
      itemCount: cart.items.reduce((sum, item) => sum + item.quantity, 0),
      subtotalPaise: cart.pricing.subtotalPaise,
      taxPaise: cart.pricing.taxPaise,
      deliveryFeePaise: cart.pricing.deliveryFeePaise,
      totalPaise: cart.pricing.totalPaise,
      estimatedMinutes: cart.restaurant.estimatedMinutes,
      deliveryAddress: address || "Please confirm delivery address",
    },
  };
}

export const prepareCheckoutQuote = previewOrder;

export interface PlaceOrderResult {
  ok: boolean;
  error?: string;
  order?: {
    id: string;
    orderNumber: string;
    status: string;
    totalPaise: number;
    estimatedMinutes: number;
    estimatedDeliveryAt: string;
    restaurantName: string;
  };
}

function generateOrderNumber(): string {
  const code = randomBytes(3).toString("hex").toUpperCase();
  return `TG-${code}`;
}

export async function placeOrder(
  userId: string,
  input: {
    confirmed: boolean;
    confirmationId?: string;
    confirmationToken?: string;
    deliveryAddress?: string;
    instructions?: string;
  },
): Promise<PlaceOrderResult> {
  if (!input.confirmed) {
    return {
      ok: false,
      error:
        "Order not placed: explicit user confirmation (confirmed: true) is required before placing any order.",
    };
  }

  const confirmationId = (input.confirmationId ?? input.confirmationToken ?? "").trim();
  if (!confirmationId) {
    return {
      ok: false,
      error: "A valid confirmationId from previewOrder is required.",
    };
  }

  const cart = await getCart(userId);
  if (cart.items.length === 0 || !cart.restaurant) {
    return { ok: false, error: "Your cart is empty." };
  }

  if (!cart.guardrails.ok) {
    return {
      ok: false,
      error:
        "Order blocked by safety guardrails: " +
        cart.guardrails.violations.map((v) => v.reason).join(" "),
    };
  }

  const deliveryAddress = (input.deliveryAddress ?? cart.deliveryAddress).trim();
  if (!deliveryAddress) {
    return {
      ok: false,
      error: "Please provide a delivery address before placing your order.",
    };
  }

  const db = getDb();
  const now = new Date();

  // Single atomic conditional UPDATE guarantees a confirmation ID can ONLY be consumed once,
  // by its owning user, before expiry, and for the exact unchanged cart/total/restaurant.
  const [consumed] = await db
    .update(confirmations)
    .set({ usedAt: now })
    .where(
      and(
        eq(confirmations.id, confirmationId),
        eq(confirmations.userId, userId),
        isNull(confirmations.usedAt),
        gt(confirmations.expiresAt, now),
        eq(confirmations.cartFingerprint, cart.fingerprint),
        eq(confirmations.totalPaise, cart.pricing.totalPaise),
        eq(confirmations.restaurantId, cart.restaurant.id),
      ),
    )
    .returning();

  if (!consumed) {
    const [existing] = await db
      .select()
      .from(confirmations)
      .where(eq(confirmations.id, confirmationId))
      .limit(1);

    const diagnosis = validateConfirmationRecord(
      existing ?? null,
      {
        userId,
        restaurantId: cart.restaurant.id,
        cartFingerprint: cart.fingerprint,
        totalPaise: cart.pricing.totalPaise,
      },
      now,
    );
    return {
      ok: false,
      error:
        diagnosis.error ??
        "Invalid or expired confirmation ID. Please run checkout preview again and confirm.",
    };
  }

  const estimatedDeliveryAt = new Date(
    now.getTime() + cart.restaurant.estimatedMinutes * 60_000,
  );
  const orderNumber = generateOrderNumber();

  const [order] = await db
    .insert(orders)
    .values({
      orderNumber,
      userId,
      restaurantId: cart.restaurant.id,
      status: "placed",
      subtotalPaise: cart.pricing.subtotalPaise,
      taxPaise: cart.pricing.taxPaise,
      deliveryFeePaise: cart.pricing.deliveryFeePaise,
      totalPaise: cart.pricing.totalPaise,
      estimatedMinutes: cart.restaurant.estimatedMinutes,
      estimatedDeliveryAt,
      deliveryAddress,
      instructions: input.instructions ?? cart.instructions,
      confirmedAt: now,
      guardrailSnapshot: cart.guardrails as unknown as Record<string, unknown>,
    })
    .returning();

  await db.insert(orderItems).values(
    cart.items.map((item) => ({
      orderId: order.id,
      menuItemId: item.menuItemId,
      nameSnapshot: item.name,
      unitPricePaise: item.unitPricePaise,
      quantity: item.quantity,
      dietSnapshot: item.diet,
      allergensSnapshot: item.allergens,
      notes: item.notes,
    })),
  );

  await db.insert(orderEvents).values({
    orderId: order.id,
    status: "placed",
    message: getStatusMessage("PLACED"),
  });

  await db.delete(cartItems).where(eq(cartItems.cartId, cart.cartId));
  await db
    .update(carts)
    .set({ restaurantId: null, instructions: "", updatedAt: new Date() })
    .where(and(eq(carts.id, cart.cartId), eq(carts.userId, userId)));

  return {
    ok: true,
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      status: "PLACED",
      totalPaise: order.totalPaise,
      estimatedMinutes: order.estimatedMinutes,
      estimatedDeliveryAt: order.estimatedDeliveryAt.toISOString(),
      restaurantName: cart.restaurant.name,
    },
  };
}

export const placeConfirmedOrder = placeOrder;
