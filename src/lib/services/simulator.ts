import type { OrderStatus } from "@/lib/utils";

const PROGRESSION: OrderStatus[] = [
  "placed",
  "confirmed",
  "preparing",
  "out_for_delivery",
  "delivered",
];

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  placed: "Order received by Twiggy Genie after your confirmation.",
  confirmed: "Restaurant accepted your order and verified dietary/allergen notes.",
  preparing: "Chef is freshly preparing your meal.",
  out_for_delivery: "Delivery partner picked up your order and is on the way.",
  delivered: "Order delivered! Enjoy your safe meal.",
  cancelled: "Order was cancelled before dispatch.",
};

export function getNextOrderStatus(current: OrderStatus): OrderStatus | null {
  if (current === "cancelled" || current === "delivered") return null;
  const idx = PROGRESSION.indexOf(current);
  if (idx === -1 || idx >= PROGRESSION.length - 1) return null;
  return PROGRESSION[idx + 1];
}

export function getStatusMessage(status: OrderStatus): string {
  return STATUS_MESSAGES[status];
}

export function canCancelOrder(status: OrderStatus): boolean {
  return status === "placed" || status === "confirmed";
}

export function getOrderProgressSteps(): Array<{ status: OrderStatus; label: string }> {
  return [
    { status: "placed", label: "Placed" },
    { status: "confirmed", label: "Confirmed" },
    { status: "preparing", label: "Preparing" },
    { status: "out_for_delivery", label: "On the way" },
    { status: "delivered", label: "Delivered" },
  ];
}
