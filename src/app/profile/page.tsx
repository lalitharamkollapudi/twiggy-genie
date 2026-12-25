"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Copy,
  KeyRound,
  MapPin,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { COMMON_ALLERGENS, DIET_TYPES, paiseToRupees, type DietType } from "@/lib/utils";

interface ApiTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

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
  const [city, setCity] = useState("Bengaluru");
  const [latInput, setLatInput] = useState("");
  const [lngInput, setLngInput] = useState("");
  const [effectiveCoords, setEffectiveCoords] = useState<{
    lat: number | null;
    lng: number | null;
    source: "user" | "city_center" | "none";
  }>({ lat: null, lng: null, source: "none" });
  const [notes, setNotes] = useState("");

  // MCP Token state
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [tokenName, setTokenName] = useState("MCP Client");
  const [creatingToken, setCreatingToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const loadTokens = useCallback(async () => {
    const res = await fetch("/api/tokens");
    if (res.ok) {
      const data = await res.json();
      setTokens(data.tokens ?? []);
    }
  }, []);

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
          setCity(data.profile.city ?? "Bengaluru");
          setLatInput(data.profile.lat !== null ? String(data.profile.lat) : "");
          setLngInput(data.profile.lng !== null ? String(data.profile.lng) : "");
          setEffectiveCoords({
            lat: data.profile.effectiveLat ?? null,
            lng: data.profile.effectiveLng ?? null,
            source: data.profile.coordinatesSource ?? "none",
          });
          setNotes(data.profile.notes);
        }
        await loadTokens();
      })
      .finally(() => setLoading(false));
  }, [router, loadTokens]);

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

    const parsedLat = latInput.trim() === "" ? null : Number(latInput);
    const parsedLng = lngInput.trim() === "" ? null : Number(lngInput);
    if (
      (parsedLat !== null && Number.isNaN(parsedLat)) ||
      (parsedLng !== null && Number.isNaN(parsedLng))
    ) {
      setError("Latitude and longitude must be valid numbers (or leave both blank).");
      setSaving(false);
      return;
    }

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
          city,
          lat: parsedLat,
          lng: parsedLng,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save preferences.");
        return;
      }
      if (data.profile) {
        setEffectiveCoords({
          lat: data.profile.effectiveLat ?? null,
          lng: data.profile.effectiveLng ?? null,
          source: data.profile.coordinatesSource ?? "none",
        });
      }
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateToken() {
    setCreatingToken(true);
    setTokenError(null);
    setCopiedToken(false);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: tokenName.trim() || "MCP Token" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTokenError(data.error ?? "Could not create MCP token.");
        return;
      }
      setNewlyCreatedToken(data.token);
      setTokenName("MCP Client");
      await loadTokens();
    } finally {
      setCreatingToken(false);
    }
  }

  async function handleRevokeToken(id: string) {
    setTokenError(null);
    const res = await fetch(`/api/tokens/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setTokenError(data.error ?? "Could not revoke token.");
      return;
    }
    await loadTokens();
  }

  async function handleCopyToken() {
    if (!newlyCreatedToken) return;
    await navigator.clipboard.writeText(newlyCreatedToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Navbar
        user={email ? { name, email } : null}
        diet={diet}
        allergenCount={allergens.length}
      />

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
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

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">City</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setSaved(false);
                    }}
                    placeholder="Bengaluru"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                  />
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
                    placeholder="House/Flat, Street, Area"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                  <MapPin className="h-3.5 w-3.5 text-[var(--brand)]" />
                  Location coordinates (optional)
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={latInput}
                    onChange={(e) => {
                      setLatInput(e.target.value);
                      setSaved(false);
                    }}
                    placeholder="Latitude (e.g. 12.9716)"
                    className="w-full rounded-lg border border-[var(--border)] bg-white px-3 py-1.5 text-xs outline-none focus:border-[var(--brand)]"
                  />
                  <input
                    type="text"
                    value={lngInput}
                    onChange={(e) => {
                      setLngInput(e.target.value);
                      setSaved(false);
                    }}
                    placeholder="Longitude (e.g. 77.5946)"
                    className="w-full rounded-lg border border-[var(--border)] bg-white px-3 py-1.5 text-xs outline-none focus:border-[var(--brand)]"
                  />
                </div>
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  {effectiveCoords.lat !== null && effectiveCoords.lng !== null
                    ? `Active coordinates: ${effectiveCoords.lat}, ${effectiveCoords.lng} (${
                        effectiveCoords.source === "city_center"
                          ? `centre of ${city} restaurants`
                          : "custom"
                      })`
                    : "Leave blank to automatically use the centre of your city's restaurants."}
                </p>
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

        {/* MCP Access Tokens */}
        {!loading && (
          <div className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-sm sm:p-8">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <KeyRound className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-[var(--text)]">MCP Access Tokens</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Only the SHA-256 hash is stored in Postgres. Tokens are shown once at creation.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                placeholder="Token label (e.g. Claude Desktop)"
                className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--brand)]"
              />
              <button
                type="button"
                disabled={creatingToken}
                onClick={handleCreateToken}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--brand-hover)] disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {creatingToken ? "Creating…" : "Create MCP token"}
              </button>
            </div>

            {tokenError && (
              <div className="mt-3 rounded-xl bg-red-50 px-3.5 py-2 text-xs text-red-700">
                {tokenError}
              </div>
            )}

            {newlyCreatedToken && (
              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
                <div className="text-xs font-bold text-amber-900">
                  Copy your new MCP token now — it will not be shown again!
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <code className="flex-1 overflow-x-auto rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-[var(--text)]">
                    {newlyCreatedToken}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyToken}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedToken ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5">
              {tokens.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No MCP tokens created yet. Click &ldquo;Create MCP token&rdquo; above to connect
                  an external MCP client.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
                  {tokens.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[var(--text)]">{t.name}</span>
                          <code className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                            {t.tokenPrefix}
                          </code>
                          {t.revokedAt && (
                            <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                              revoked
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          Created {new Date(t.createdAt).toLocaleDateString()}
                          {t.lastUsedAt
                            ? ` • Last used ${new Date(t.lastUsedAt).toLocaleDateString()}`
                            : " • Never used"}
                        </div>
                      </div>
                      {!t.revokedAt && (
                        <button
                          type="button"
                          onClick={() => handleRevokeToken(t.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Revoke
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
