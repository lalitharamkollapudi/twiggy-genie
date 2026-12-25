import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, orderEvents, orderItems, orders, restaurants } from "@/lib/db";
import type { DietType, OrderStatus } from "@/lib/utils";
import {
  canCancelOrder,
  computeOrderStatusFromTimestamps,
  fromLifecycleStatus,
  getNextOrderStatus,
  getStatusMessage,
  type LifecycleStatus,
} from "./simulator";

export interface OrderDetailView {
  id: string;
  orderNumber: string;
  restaurantId: string;
  restaurantName: string;
  status: OrderStatus;
  lifecycleStatus: LifecycleStatus;
  canCancel: boolean;
  subtotalPaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  estimatedMinutes: number;
  estimatedDeliveryAt: string;
  deliveryAddress: string;
  instructions: string;
  createdAt: string;
  items: Array<{
    id: string;
    name: string;
    quantity: number;
    unitPricePaise: number;
    diet: DietType;
    allergens: string[];
  }>;
  events: Array<{
    id: string;
    status: OrderStatus;
    message: string;
    createdAt: string;
  }>;
}

export async function listUserOrders(userId: string): Promise<OrderDetailView[]> {
  const db = getDb();
  const rows = await db
    .select({
      order: orders,
      restaurantName: restaurants.name,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt));

  const detailed: OrderDetailView[] = [];
  for (const row of rows) {
    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, row.order.id));
    const events = await db
      .select()
      .from(orderEvents)
      .where(eq(orderEvents.orderId, row.order.id))
      .orderBy(asc(orderEvents.createdAt));

    const lifecycleStatus = computeOrderStatusFromTimestamps({
      placedAt: row.order.confirmedAt ?? row.order.createdAt,
      estimatedMinutes: row.order.estimatedMinutes,
      storedStatus: row.order.status,
    });

    detailed.push({
      id: row.order.id,
      orderNumber: row.order.orderNumber,
      restaurantId: row.order.restaurantId,
      restaurantName: row.restaurantName,
      status: fromLifecycleStatus(lifecycleStatus),
      lifecycleStatus,
      canCancel: canCancelOrder(lifecycleStatus),
      subtotalPaise: row.order.subtotalPaise,
      taxPaise: row.order.taxPaise,
      deliveryFeePaise: row.order.deliveryFeePaise,
      totalPaise: row.order.totalPaise,
      estimatedMinutes: row.order.estimatedMinutes,
      estimatedDeliveryAt: row.order.estimatedDeliveryAt.toISOString(),
      deliveryAddress: row.order.deliveryAddress,
      instructions: row.order.instructions,
      createdAt: row.order.createdAt.toISOString(),
      items: items.map((i) => ({
        id: i.id,
        name: i.nameSnapshot,
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
        diet: i.dietSnapshot,
        allergens: i.allergensSnapshot,
      })),
      events: events.map((e) => ({
        id: e.id,
        status: e.status,
        message: e.message,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  }

  return detailed;
}

export async function getOrderById(
  userId: string,
  orderId: string,
): Promise<OrderDetailView | null> {
  const all = await listUserOrders(userId);
  return all.find((o) => o.id === orderId || o.orderNumber === orderId) ?? null;
}

export const trackOrder = getOrderById;

export async function advanceOrderStatus(
  userId: string,
  orderId: string,
): Promise<{ ok: boolean; error?: string; order?: OrderDetailView }> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!existing) return { ok: false, error: "Order not found." };

  const currentLifecycle = computeOrderStatusFromTimestamps({
    placedAt: existing.confirmedAt ?? existing.createdAt,
    estimatedMinutes: existing.estimatedMinutes,
    storedStatus: existing.status,
  });
  const nextStatus = getNextOrderStatus(fromLifecycleStatus(currentLifecycle));
  if (!nextStatus) {
    return {
      ok: false,
      error: `Order is already ${currentLifecycle} and cannot advance further.`,
    };
  }

  await db
    .update(orders)
    .set({ status: nextStatus, updatedAt: new Date() })
    .where(and(eq(orders.id, existing.id), eq(orders.userId, userId)));

  await db.insert(orderEvents).values({
    orderId: existing.id,
    status: nextStatus,
    message: getStatusMessage(nextStatus),
  });

  const updated = await getOrderById(userId, existing.id);
  return { ok: true, order: updated ?? undefined };
}

export async function cancelOrder(
  userId: string,
  orderId: string,
): Promise<{ ok: boolean; error?: string; order?: OrderDetailView }> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!existing) return { ok: false, error: "Order not found." };

  const currentLifecycle = computeOrderStatusFromTimestamps({
    placedAt: existing.confirmedAt ?? existing.createdAt,
    estimatedMinutes: existing.estimatedMinutes,
    storedStatus: existing.status,
  });

  if (!canCancelOrder(currentLifecycle)) {
    return {
      ok: false,
      error: `Order cannot be cancelled while in "${currentLifecycle}" state. Cancellation is only allowed while PLACED or ACCEPTED.`,
    };
  }

  await db
    .update(orders)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(orders.id, existing.id), eq(orders.userId, userId)));

  await db.insert(orderEvents).values({
    orderId: existing.id,
    status: "cancelled",
    message: getStatusMessage("CANCELLED"),
  });

  const updated = await getOrderById(userId, existing.id);
  return { ok: true, order: updated ?? undefined };
}
