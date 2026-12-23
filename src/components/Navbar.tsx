"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, ShieldCheck, Sparkles, User } from "lucide-react";

interface NavbarProps {
  user: {
    name: string;
    email: string;
  } | null;
  diet?: string;
  allergenCount?: number;
}

export function Navbar({ user, diet, allergenCount }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand)] text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <div className="text-base font-bold tracking-tight text-[var(--text)]">
              Twiggy Genie
            </div>
            <div className="text-[11px] font-medium text-[var(--text-muted)]">
              Ask • Verify • Confirm
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3">
          {user && diet && (
            <Link
              href="/profile"
              className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 sm:inline-flex"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span className="capitalize">{diet}</span>
              {allergenCount ? <span>• {allergenCount} allergen{allergenCount > 1 ? "s" : ""}</span> : null}
            </Link>
          )}

          {user ? (
            <>
              <Link
                href="/"
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  pathname === "/"
                    ? "bg-[var(--surface-muted)] text-[var(--text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                Chat
              </Link>
              <Link
                href="/profile"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  pathname === "/profile"
                    ? "bg-[var(--surface-muted)] text-[var(--text)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                <User className="h-4 w-4" />
                <span className="hidden sm:inline">{user.name.split(" ")[0]}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm font-medium text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--text-muted)] transition hover:text-[var(--text)]"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg bg-[var(--brand)] px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-[var(--brand-hover)]"
              >
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
