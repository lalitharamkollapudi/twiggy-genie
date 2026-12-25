"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { formatINR } from "@/lib/utils";
import type { CartView } from "@/lib/services/cart";

interface CartPanelProps {
  cart: CartView | null;
  onRefresh: () => Promise<void>;
  onAskConfirm: (confirmationSummary: string, confirmationToken: string) => void;
  onOrderPlaced: () => Promise<void>;
}

export function CartPanel({
  cart,
  onRefresh,
  onAskConfirm,
  onOrderPlaced,
}: CartPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [addressDirty, setAddressDirty] = useState(false);

  useEffect(() => {
    if (!addressDirty && cart?.deliveryAddress !== undefined) {
      setAddress(cart.deliveryAddress);
    }
  }, [cart?.deliveryAddress, addressDirty]);

  async function updateQty(menuItemId: string, quantity: number) {
    setBusy(true);
    setError(null);
    setPendingToken(null);
    try {
      const res = await fetch("/api/cart/items", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ menuItemId, quantity }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Could not update cart.");
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    setBusy(true);
    setError(null);
    setPendingToken(null);
    try {
      await fetch("/api/cart", { method: "DELETE" });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handlePrepareCheckout() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/orders/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliveryAddress: address.trim() || cart?.deliveryAddress || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Checkout blocked by guardrails.");
        return;
      }
      const token = data.quote.confirmationToken as string;
      setPendingToken(token);
      onAskConfirm(
        `Please review your order from ${data.quote.summary.restaurantName}: total ${formatINR(data.quote.summary.totalPaise)} (ETA ~${data.quote.summary.estimatedMinutes} min).`,
        token,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOrder() {
    if (!pendingToken) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmed: true,
          confirmationToken: pendingToken,
          deliveryAddress: address.trim() || cart?.deliveryAddress || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not place order.");
        return;
      }
      setPendingToken(null);
      await onRefresh();
      await onOrderPlaced();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-[var(--brand)]" />
          <h2 className="text-sm font-bold text-[var(--text)]">Your Cart</h2>
        </div>
        {cart && cart.items.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {!cart || cart.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] px-4 py-8 text-center">
          <p className="text-sm font-medium text-[var(--text)]">Cart is empty</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Ask Twiggy Genie to find a safe meal matching your diet and budget.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {cart.restaurant && (
            <div className="rounded-xl bg-[var(--surface-muted)] px-3 py-2 text-xs">
              <div className="font-semibold text-[var(--text)]">{cart.restaurant.name}</div>
              <div className="text-[var(--text-muted)]">
                {cart.restaurant.area} • ETA ~{cart.restaurant.estimatedMinutes} min
              </div>
            </div>
          )}

          <ul className="divide-y divide-[var(--border)]">
            {cart.items.map((item) => (
              <li key={item.menuItemId} className="flex items-start justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text)]">{item.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 capitalize">
                      {item.diet}
                    </span>
                    <span>{formatINR(item.unitPricePaise)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateQty(item.menuItemId, item.quantity - 1)}
                    className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border)] hover:bg-[var(--surface-muted)]"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-5 text-center text-xs font-semibold">{item.quantity}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateQty(item.menuItemId, item.quantity + 1)}
                    className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border)] hover:bg-[var(--surface-muted)]"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {/* Guardrail status */}
          {cart.guardrails.ok ? (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-semibold">All safety guardrails passed</div>
                {cart.guardrails.warnings.map((w, idx) => (
                  <div key={idx} className="mt-0.5 text-amber-800">
                    {w.message}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <div className="font-semibold">Blocked by guardrails</div>
                {cart.guardrails.violations.map((v, idx) => (
                  <div key={idx}>{v.reason}</div>
                ))}
              </div>
            </div>
          )}

          {/* Pricing breakdown */}
          <div className="space-y-1 border-t border-[var(--border)] pt-2.5 text-xs">
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>Subtotal</span>
              <span>{formatINR(cart.pricing.subtotalPaise)}</span>
            </div>
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>GST (5%)</span>
              <span>{formatINR(cart.pricing.taxPaise)}</span>
            </div>
            <div className="flex justify-between text-[var(--text-muted)]">
              <span>Delivery fee</span>
              <span>{formatINR(cart.pricing.deliveryFeePaise)}</span>
            </div>
            <div className="flex justify-between border-t border-[var(--border)] pt-1.5 text-sm font-bold text-[var(--text)]">
              <span>Total</span>
              <span>{formatINR(cart.pricing.totalPaise)}</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Budget cap: {formatINR(cart.budgetCapPaise)}
            </div>
          </div>

          <input
            type="text"
            value={address}
            onChange={(e) => {
              setAddressDirty(true);
              setAddress(e.target.value);
            }}
            placeholder="Delivery address"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs outline-none focus:border-[var(--brand)]"
          />

          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}

          {!pendingToken ? (
            <button
              type="button"
              disabled={busy || !cart.guardrails.ok}
              onClick={handlePrepareCheckout}
              className="w-full rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--brand-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Checking safety…" : "Review & Confirm Order"}
            </button>
          ) : (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs font-medium text-amber-900">
                Confirm placing this order for{" "}
                <strong>{formatINR(cart.pricing.totalPaise)}</strong>?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmOrder}
                  className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  {busy ? "Placing…" : "Yes, Place Order"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingToken(null)}
                  className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
