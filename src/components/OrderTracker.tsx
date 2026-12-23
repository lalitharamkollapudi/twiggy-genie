"use client";

import { useState } from "react";
import { Bike, CheckCircle2, Clock, PackageCheck, XCircle } from "lucide-react";
import { formatINR } from "@/lib/utils";
import type { OrderDetailView } from "@/lib/services/orders";
import { canCancelOrder, getOrderProgressSteps } from "@/lib/services/simulator";

interface OrderTrackerProps {
  orders: OrderDetailView[];
  onRefresh: () => Promise<void>;
}

const STEPS = getOrderProgressSteps();

export function OrderTracker({ orders, onRefresh }: OrderTrackerProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  async function mutate(id: string, action: "advance" | "cancel") {
    setBusyId(id);
    try {
      await fetch(`/api/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <Bike className="h-4 w-4 text-[var(--brand)]" />
        <h2 className="text-sm font-bold text-[var(--text)]">Order Tracker</h2>
      </div>

      {orders.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] px-4 py-6 text-center text-xs text-[var(--text-muted)]">
          No orders yet. Confirm a checkout to track delivery live.
        </p>
      ) : (
        <div className="space-y-3">
          {orders.slice(0, 3).map((order) => {
            const currentIdx = STEPS.findIndex((s) => s.status === order.status);
            const isCancelled = order.status === "cancelled";

            return (
              <div
                key={order.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-[var(--text)]">
                      {order.orderNumber} • {order.restaurantName}
                    </div>
                    <div className="mt-0.5 text-[var(--text-muted)]">
                      {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                    </div>
                  </div>
                  <div className="text-right font-semibold text-[var(--text)]">
                    {formatINR(order.totalPaise)}
                  </div>
                </div>

                {isCancelled ? (
                  <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 font-medium text-red-700">
                    <XCircle className="h-3.5 w-3.5" />
                    Order cancelled
                  </div>
                ) : (
                  <>
                    <div className="mt-3 flex items-center justify-between gap-1">
                      {STEPS.map((step, idx) => {
                        const completed = idx <= currentIdx;
                        return (
                          <div key={step.status} className="flex flex-1 flex-col items-center gap-1">
                            <div
                              className={`h-1.5 w-full rounded-full ${
                                completed ? "bg-emerald-500" : "bg-[var(--border)]"
                              }`}
                            />
                            <span
                              className={`text-[10px] ${
                                completed
                                  ? "font-semibold text-emerald-700"
                                  : "text-[var(--text-muted)]"
                              }`}
                            >
                              {step.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1">
                        {order.status === "delivered" ? (
                          <PackageCheck className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        ETA ~{order.estimatedMinutes} min
                      </span>

                      <div className="flex items-center gap-1.5">
                        {order.status !== "delivered" && (
                          <button
                            type="button"
                            disabled={busyId === order.id}
                            onClick={() => mutate(order.id, "advance")}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-white px-2 py-1 font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]"
                          >
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            Simulate next
                          </button>
                        )}
                        {canCancelOrder(order.status) && (
                          <button
                            type="button"
                            disabled={busyId === order.id}
                            onClick={() => mutate(order.id, "cancel")}
                            className="rounded-md border border-red-200 bg-white px-2 py-1 font-medium text-red-600 hover:bg-red-50"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
