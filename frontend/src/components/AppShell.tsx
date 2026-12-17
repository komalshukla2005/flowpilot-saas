"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronRight,
  CreditCard,
  Globe,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Logo } from "@/components/Logo";
import { PlanBadge } from "@/components/ScoreVisuals";

function getPageLabel(pathname: string | null): string {
  if (!pathname) return "Dashboard";
  if (pathname.startsWith("/dashboard/admin")) return "Admin Panel";
  if (pathname.startsWith("/dashboard/billing")) return "Billing & Plan";
  if (pathname.startsWith("/dashboard/websites/")) return "Audit Report";
  return "Websites";
}

export function AppShell({
  children,
  requireAdmin = false,
}: {
  children: React.ReactNode;
  requireAdmin?: boolean;
}) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace(
        `/login?next=${encodeURIComponent(pathname || "/dashboard")}`
      );
    } else if (!loading && user && requireAdmin && user.role !== "admin") {
      router.replace("/dashboard");
    }
  }, [loading, user, requireAdmin, router, pathname]);

  if (loading || !user || (requireAdmin && user.role !== "admin")) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
          <p className="text-sm font-medium text-slate-600">
            Loading your workspace…
          </p>
        </div>
      </div>
    );
  }

  const navItems = [
    { href: "/dashboard", label: "Websites", icon: Globe },
    { href: "/dashboard/billing", label: "Billing & Plan", icon: CreditCard },
    ...(user.role === "admin"
      ? [{ href: "/dashboard/admin", label: "Admin Panel", icon: ShieldCheck }]
      : []),
  ];

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      router.replace("/login");
    } finally {
      setLoggingOut(false);
    }
  };

  const pageLabel = getPageLabel(pathname);

  const renderSidebar = (isCompact: boolean, isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div
          className={`flex h-16 items-center border-b border-slate-100 ${
            isCompact ? "justify-center px-2" : "justify-between px-5"
          }`}
        >
          <Logo
            href={user.role === "admin" ? "/dashboard/admin" : "/dashboard"}
            iconOnly={isCompact}
          />
          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}
        </div>

        <nav className={`mt-4 space-y-1 ${isCompact ? "px-2" : "px-3"}`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard" ||
                  pathname?.startsWith("/dashboard/websites")
                : pathname?.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                title={isCompact ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center rounded-xl text-sm font-medium transition ${
                  isCompact
                    ? "justify-center px-2 py-2.5"
                    : "gap-3 px-3.5 py-2.5"
                } ${
                  active
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? "text-indigo-600" : "text-slate-400"}`}
                />
                {!isCompact ? <span>{item.label}</span> : null}
              </Link>
            );
          })}
        </nav>

        {user.plan === "free" && !isCompact ? (
          <div className="mx-3 mt-6 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-4">
            <div className="flex items-center gap-2 text-indigo-700">
              <Sparkles className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-wide">
                Unlock AI Audits
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Upgrade to Pro or Business for hourly/15-min schedules and Gemini AI
              improvement tips.
            </p>
            <Link
              href="/dashboard/billing"
              onClick={() => setMobileOpen(false)}
              className="mt-3 inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
            >
              Upgrade Plan
            </Link>
          </div>
        ) : null}
      </div>

      <div className={`border-t border-slate-200 ${isCompact ? "p-2.5" : "p-4"}`}>
        {!isCompact ? (
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {user.name}
              </p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
            <PlanBadge plan={user.plan} />
          </div>
        ) : null}
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          title={isCompact ? "Sign out" : undefined}
          className={`flex w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 ${
            isCompact ? "p-2.5" : "gap-2 px-3 py-2"
          }`}
        >
          {loggingOut ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <LogOut className="h-4 w-4" />
          )}
          {!isCompact ? <span>Sign out</span> : null}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Collapsible Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-slate-200 bg-white transition-all duration-200 lg:block ${
          collapsed ? "w-[74px]" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen">
          {renderSidebar(collapsed, false)}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white shadow-xl">
            {renderSidebar(false, true)}
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Navbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          {/* Left: Mobile Menu + Desktop Sidebar Collapse Toggle + Breadcrumb */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <Logo href="/dashboard" />
            </div>

            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              className="hidden rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 hover:text-indigo-600 lg:inline-flex"
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <div className="hidden items-center gap-2 text-sm lg:flex">
              <span className="font-medium text-slate-400">Workspace</span>
              <ChevronRight className="h-4 w-4 text-slate-300" />
              <span className="font-semibold text-slate-900">{pageLabel}</span>
            </div>
          </div>

          {/* Right: Worker Status + Plan Link + Static Profile Pill (no dropdown) */}
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Worker Online
            </span>

            <Link
              href="/dashboard/billing"
              className="hidden transition hover:opacity-85 sm:inline-flex"
              title="Manage subscription plan"
            >
              <PlanBadge plan={user.plan} />
            </Link>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-1.5">
              <p className="max-w-[160px] truncate text-xs font-semibold text-slate-900">
                {user.name}
              </p>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
