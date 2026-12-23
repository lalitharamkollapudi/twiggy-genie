"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Sparkles, UtensilsCrossed } from "lucide-react";
import { CartPanel } from "@/components/CartPanel";
import { Chat } from "@/components/Chat";
import { Navbar } from "@/components/Navbar";
import { OrderTracker } from "@/components/OrderTracker";
import type { CartView } from "@/lib/services/cart";
import type { OrderDetailView } from "@/lib/services/orders";
import type { UserProfileView } from "@/lib/services/profile";

export default function HomePage() {
  const [authLoaded, setAuthLoaded] = useState(false);
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);
  const [profile, setProfile] = useState<UserProfileView | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderDetailView[]>([]);
  const [externalPrompt, setExternalPrompt] = useState<string | null>(null);

  const loadCart = useCallback(async () => {
    const res = await fetch("/api/cart");
    if (res.ok) {
      const data = await res.json();
      setCart(data.cart);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    const res = await fetch("/api/orders");
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders ?? []);
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then(async (data) => {
        if (data.user) {
          setUser({ name: data.user.name, email: data.user.email });
          setProfile(data.profile ?? null);
          await Promise.all([loadCart(), loadOrders()]);
        }
      })
      .finally(() => setAuthLoaded(true));
  }, [loadCart, loadOrders]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadCart(), loadOrders()]);
  }, [loadCart, loadOrders]);

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Navbar
        user={user}
        diet={profile?.diet}
        allergenCount={profile?.allergens.length}
      />

      {!authLoaded ? (
        <main className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[var(--text-muted)]">
          Loading Twiggy Genie…
        </main>
      ) : !user ? (
        <main className="mx-auto max-w-4xl px-4 py-16 text-center sm:px-6">
          <span className="mx-auto mb-5 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" />
            Server-verified diet, allergen & budget guardrails
          </span>
          <h1 className="text-4xl font-extrabold tracking-tight text-[var(--text)] sm:text-5xl">
            Order food safely with{" "}
            <span className="text-[var(--brand)]">Twiggy Genie</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-[var(--text-muted)]">
            A smart AI assistant powered by MCP tools, Neon Postgres, Gemini 3.5 Flash-Lite, and
            Groq fallback. It discovers safe meals, verifies every ingredient, and places your
            order <strong>only after you say yes</strong>.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--brand-hover)]"
            >
              <Sparkles className="h-4 w-4" />
              Get started free
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-white px-6 py-3 text-sm font-semibold text-[var(--text)] transition hover:bg-[var(--surface-muted)]"
            >
              <UtensilsCrossed className="h-4 w-4" />
              Log in
            </Link>
          </div>

          <div className="mt-14 grid gap-4 text-left sm:grid-cols-3">
            {[
              {
                title: "Strict Guardrails",
                body: "Diet (veg, vegan, Jain, eggetarian), hidden allergen scanning, and INR budget caps enforced server-side.",
              },
              {
                title: "MCP Tool Trace",
                body: "Inspect every tool call the AI agent runs against your live Neon Postgres menu and cart.",
              },
              {
                title: "Explicit Consent",
                body: "Checkout requires a signed confirmation token and your explicit approval before placing an order.",
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm"
              >
                <h2 className="text-sm font-bold text-[var(--text)]">{card.title}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
                  {card.body}
                </p>
              </div>
            ))}
          </div>
        </main>
      ) : (
        <main className="mx-auto grid max-w-7xl gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[1fr_360px]">
          <Chat
            onToolCompleted={refreshAll}
            externalPrompt={externalPrompt}
            onExternalPromptConsumed={() => setExternalPrompt(null)}
          />
          <aside className="space-y-4">
            <CartPanel
              cart={cart}
              onRefresh={loadCart}
              onAskConfirm={(summary) => setExternalPrompt(`Please verify: ${summary}`)}
              onOrderPlaced={refreshAll}
            />
            <OrderTracker orders={orders} onRefresh={loadOrders} />
          </aside>
        </main>
      )}
    </div>
  );
}
