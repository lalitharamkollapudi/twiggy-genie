import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { signConfirmationToken, verifyConfirmationToken } from "@/lib/auth/token";
import { cartItems, carts, getDb, orderEvents, orderItems, orders } from "@/lib/db";
import type { GuardrailResult } from "@/lib/guardrails";
import { getCart, type CartView } from "./cart";
import { getStatusMessage } from "./simulator";

export interface CheckoutQuote {
  ok: boolean;
  error?: string;
  cart: CartView;
  guardrails: GuardrailResult;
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

export async function prepareCheckoutQuote(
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
      .where(eq(carts.id, cart.cartId));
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

  const confirmationToken = await signConfirmationToken({
    userId,
    cartFingerprint: cart.fingerprint,
    totalPaise: cart.pricing.totalPaise,
    restaurantId: cart.restaurant.id,
  });

  return {
    ok: true,
    cart: { ...cart, deliveryAddress: address, instructions },
    guardrails: cart.guardrails,
    confirmationToken,
    expiresInSeconds: 600,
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

export async function placeConfirmedOrder(
  userId: string,
  input: {
    confirmed: boolean;
    confirmationToken: string;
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

  const tokenPayload = await verifyConfirmationToken(input.confirmationToken);
  if (!tokenPayload || tokenPayload.userId !== userId) {
    return {
      ok: false,
      error:
        "Invalid or expired confirmation token. Please run checkout preview again and confirm.",
    };
  }

  const cart = await getCart(userId);
  if (cart.items.length === 0 || !cart.restaurant) {
    return { ok: false, error: "Your cart is empty." };
  }

  if (
    tokenPayload.cartFingerprint !== cart.fingerprint ||
    tokenPayload.totalPaise !== cart.pricing.totalPaise ||
    tokenPayload.restaurantId !== cart.restaurant.id
  ) {
    return {
      ok: false,
      error:
        "Your cart changed since the checkout summary was generated. Please prepare a fresh summary and confirm again.",
    };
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
    message: getStatusMessage("placed"),
  });

  await db.delete(cartItems).where(eq(cartItems.cartId, cart.cartId));
  await db
    .update(carts)
    .set({ restaurantId: null, instructions: "", updatedAt: new Date() })
    .where(eq(carts.id, cart.cartId));

  return {
    ok: true,
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      totalPaise: order.totalPaise,
      estimatedMinutes: order.estimatedMinutes,
      estimatedDeliveryAt: order.estimatedDeliveryAt.toISOString(),
      restaurantName: cart.restaurant.name,
    },
  };
}
