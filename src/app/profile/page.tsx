"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { COMMON_ALLERGENS, DIET_TYPES, paiseToRupees, type DietType } from "@/lib/utils";

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [maxBudgetRupees, setMaxBudgetRupees] = useState(500);
  const [spicePreference, setSpicePreference] = useState<"mild" | "medium" | "spicy">("medium");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    fetch("/api/profile")
      .then(async (res) => {
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        const data = await res.json();
        if (data.profile) {
          setName(data.profile.name);
          setEmail(data.profile.email);
          setDiet(data.profile.diet);
          setAllergens(data.profile.allergens);
          setMaxBudgetRupees(paiseToRupees(data.profile.maxBudgetPaise));
          setSpicePreference(data.profile.spicePreference);
          setDeliveryAddress(data.profile.deliveryAddress);
          setNotes(data.profile.notes);
        }
      })
      .finally(() => setLoading(false));
  }, [router]);

  function toggleAllergen(item: string) {
    setSaved(false);
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          diet,
          allergens,
          maxBudgetRupees,
          spicePreference,
          deliveryAddress,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save preferences.");
        return;
      }
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Navbar
        user={email ? { name, email } : null}
        diet={diet}
        allergenCount={allergens.length}
      />

      <main className="mx-auto max-w-2xl px-4 py-8">
        <div className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-bold text-[var(--text)]">Safety Profile</h1>
              <p className="text-xs text-[var(--text-muted)]">
                These guardrails are strictly enforced on every cart addition and checkout
              </p>
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-[var(--text-muted)]">Loading profile…</div>
          ) : (
            <form onSubmit={handleSave} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setSaved(false);
                    }}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Max order budget (₹)</label>
                  <input
                    type="number"
                    min={50}
                    max={50000}
                    value={maxBudgetRupees}
                    onChange={(e) => {
                      setMaxBudgetRupees(Number(e.target.value));
                      setSaved(false);
                    }}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold">Dietary preference</label>
                <div className="flex flex-wrap gap-2">
                  {DIET_TYPES.map((option) => (
                    <button
                      type="button"
                      key={option}
                      onClick={() => {
                        setDiet(option);
                        setSaved(false);
                      }}
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize transition ${
                        diet === option
                          ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)]"
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold">Allergens to block</label>
                <div className="flex flex-wrap gap-2">
                  {COMMON_ALLERGENS.map((item) => {
                    const active = allergens.includes(item);
                    return (
                      <button
                        type="button"
                        key={item}
                        onClick={() => toggleAllergen(item)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
                          active
                            ? "border-red-500 bg-red-50 text-red-700"
                            : "border-[var(--border)] bg-white text-[var(--text-muted)]"
                        }`}
                      >
                        {item.replaceAll("_", " ")}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold">Spice preference</label>
                <div className="flex gap-2">
                  {(["mild", "medium", "spicy"] as const).map((level) => (
                    <button
                      type="button"
                      key={level}
                      onClick={() => {
                        setSpicePreference(level);
                        setSaved(false);
                      }}
                      className={`rounded-full border px-3.5 py-1 text-xs font-medium capitalize transition ${
                        spicePreference === level
                          ? "border-amber-500 bg-amber-50 text-amber-800"
                          : "border-[var(--border)] bg-white text-[var(--text-muted)]"
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Delivery address</label>
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => {
                    setDeliveryAddress(e.target.value);
                    setSaved(false);
                  }}
                  placeholder="House/Flat, Street, Area, City"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Additional notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setSaved(false);
                  }}
                  placeholder="e.g. No onion/garlic strictly, ring doorbell twice..."
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                />
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700">{error}</div>
              )}

              {saved && (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Safety profile updated successfully.
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[var(--brand)] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--brand-hover)] disabled:opacity-60"
              >
                {saving ? "Saving…" : "Save safety profile"}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
