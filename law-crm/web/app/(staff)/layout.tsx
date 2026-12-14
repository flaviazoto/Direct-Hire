"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { UserCtx, type User } from "@/components/user";

const NAV = [
  { href: "/", label: "Dashboard", icon: "◈" },
  { href: "/clients", label: "Clients", icon: "◉" },
  { href: "/documents", label: "Documents & signatures", icon: "✎" },
  { href: "/templates", label: "Templates", icon: "▤" },
  { href: "/fees", label: "Fee agreements", icon: "§" },
  { href: "/invoices", label: "Invoices", icon: "$" },
];

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    api<{ user: User }>("/auth/me")
      .then((r) => setUser(r.user))
      .catch(() => router.replace(`/login?next=${encodeURIComponent(path)}`));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setOpen(false), [path]);

  if (!user) return <div className="py-24 text-center text-sm text-slate-400">Loading…</div>;

  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const logout = async () => {
    await api("/auth/logout", { method: "POST" });
    router.replace("/login");
  };

  return (
    <UserCtx.Provider value={user}>
      <div className="min-h-screen lg:flex">
        <header className="flex items-center justify-between bg-navy-900 px-4 py-3 text-white lg:hidden">
          <span className="font-serif text-lg font-bold">Law Office CRM</span>
          <button onClick={() => setOpen(!open)} className="rounded border border-white/30 px-3 py-1 text-sm" aria-expanded={open}>Menu</button>
        </header>
        <aside className={`${open ? "block" : "hidden"} bg-navy-900 text-slate-200 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:flex-col`}>
          <div className="hidden px-6 py-6 lg:block">
            <div className="font-serif text-xl font-bold text-white">Law Office CRM</div>
            <div className="mt-0.5 text-xs text-slate-400">Documents · Signatures · Fees</div>
          </div>
          <nav className="space-y-1 px-3 py-2 lg:flex-1">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition ${active(n.href) ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"}`}>
                <span className="w-4 text-center text-gold-500">{n.icon}</span>{n.label}
              </Link>
            ))}
            <Link href="/verify" target="_blank" className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white">
              <span className="w-4 text-center text-gold-500">✓</span>Public verification page ↗
            </Link>
            {user.role === "ADMIN" && (
              <Link href="/users" className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${active("/users") ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"}`}>
                <span className="w-4 text-center text-gold-500">☰</span>Team
              </Link>
            )}
          </nav>
          <div className="border-t border-white/10 px-6 py-4 text-sm">
            <div className="font-medium text-white">{user.name}</div>
            <div className="text-xs text-slate-400">{user.email} · {user.role.toLowerCase()}</div>
            <button onClick={logout} className="mt-2 text-xs text-slate-300 underline hover:text-white">Sign out</button>
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-10">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </UserCtx.Provider>
  );
}
