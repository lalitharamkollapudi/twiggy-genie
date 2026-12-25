import type { OrderStatus } from "@/lib/utils";
import { getSimSpeed } from "./eta";

export const LIFECYCLE_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;

export type LifecycleStatus = (typeof LIFECYCLE_STATUSES)[number];

const PROGRESSION: OrderStatus[] = [
  "placed",
  "confirmed",
  "preparing",
  "out_for_delivery",
  "delivered",
];

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  placed: "Order placed after your explicit confirmation.",
  confirmed: "Restaurant accepted your order and verified dietary/allergen notes.",
  preparing: "Chef is freshly preparing your meal.",
  out_for_delivery: "Delivery partner picked up your order and is on the way.",
  delivered: "Order delivered! Enjoy your safe meal.",
  cancelled: "Order was cancelled before preparation started.",
};

export function toLifecycleStatus(status: OrderStatus | LifecycleStatus): LifecycleStatus {
  const upper = status.toUpperCase();
  if (upper === "CONFIRMED" || upper === "ACCEPTED") return "ACCEPTED";
  if (upper === "PREPARING") return "PREPARING";
  if (upper === "OUT_FOR_DELIVERY") return "OUT_FOR_DELIVERY";
  if (upper === "DELIVERED") return "DELIVERED";
  if (upper === "CANCELLED") return "CANCELLED";
  return "PLACED";
}

export function fromLifecycleStatus(status: LifecycleStatus): OrderStatus {
  switch (status) {
    case "ACCEPTED":
      return "confirmed";
    case "PREPARING":
      return "preparing";
    case "OUT_FOR_DELIVERY":
      return "out_for_delivery";
    case "DELIVERED":
      return "delivered";
    case "CANCELLED":
      return "cancelled";
    default:
      return "placed";
  }
}

export function computeOrderStatusFromTimestamps(
  input: {
    placedAt: Date;
    estimatedMinutes: number;
    storedStatus: OrderStatus | LifecycleStatus;
  },
  now = new Date(),
  simSpeed = getSimSpeed(),
): LifecycleStatus {
  const stored = toLifecycleStatus(input.storedStatus);
  if (stored === "CANCELLED") return "CANCELLED";
  if (stored === "DELIVERED") return "DELIVERED";

  const totalMinutes = Math.max(5, input.estimatedMinutes);
  const elapsedMinutes = Math.max(0, (now.getTime() - input.placedAt.getTime()) / 60_000) * simSpeed;
  const ratio = elapsedMinutes / totalMinutes;

  let derived: LifecycleStatus;
  if (ratio < 0.08) derived = "PLACED";
  else if (ratio < 0.2) derived = "ACCEPTED";
  else if (ratio < 0.6) derived = "PREPARING";
  else if (ratio < 1.0) derived = "OUT_FOR_DELIVERY";
  else derived = "DELIVERED";

  // Never regress behind a manually advanced status
  const order: LifecycleStatus[] = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ];
  return order.indexOf(derived) >= order.indexOf(stored) ? derived : stored;
}

export function getNextOrderStatus(current: OrderStatus): OrderStatus | null {
  if (current === "cancelled" || current === "delivered") return null;
  const idx = PROGRESSION.indexOf(current);
  if (idx === -1 || idx >= PROGRESSION.length - 1) return null;
  return PROGRESSION[idx + 1];
}

export function getStatusMessage(status: OrderStatus | LifecycleStatus): string {
  return STATUS_MESSAGES[fromLifecycleStatus(toLifecycleStatus(status))];
}

export function canCancelOrder(status: OrderStatus | LifecycleStatus): boolean {
  const lifecycle = toLifecycleStatus(status);
  return lifecycle === "PLACED" || lifecycle === "ACCEPTED";
}

export function getOrderProgressSteps(): Array<{ status: OrderStatus; label: string }> {
  return [
    { status: "placed", label: "Placed" },
    { status: "confirmed", label: "Accepted" },
    { status: "preparing", label: "Preparing" },
    { status: "out_for_delivery", label: "On the way" },
    { status: "delivered", label: "Delivered" },
  ];
}
