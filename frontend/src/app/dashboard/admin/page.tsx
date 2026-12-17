"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PlanBadge } from "@/components/ScoreVisuals";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { api } from "@/lib/api";
import { formatRelativeDate } from "@/lib/plans";
import type { AdminOverview, AdminUserItem } from "@/types";

export default function AdminPage() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [showRevenue, setShowRevenue] = useState(false);
  const [selectedPlanFilter, setSelectedPlanFilter] = useState<
    "all" | "business" | "pro" | "free"
  >("all");

  const formatInr = (paise: number) =>
    `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;

  const activeRevenueBucket = useMemo(() => {
    if (!overview) {
      return { revenuePaise: 0, paymentsCount: 0, mrrPaise: 0 };
    }
    const byPlan = overview.stats.revenueByPlan;
    if (byPlan && byPlan[selectedPlanFilter]) {
      return byPlan[selectedPlanFilter];
    }
    return {
      revenuePaise: overview.stats.totalRevenuePaise ?? 0,
      paymentsCount: overview.stats.successfulPaymentsCount ?? 0,
      mrrPaise: overview.stats.estimatedMrrPaise ?? 0,
    };
  }, [overview, selectedPlanFilter]);

  const revenueCardTitle =
    selectedPlanFilter === "all"
      ? "Total Revenue (Test)"
      : selectedPlanFilter === "business"
        ? "Business Revenue (Test)"
        : selectedPlanFilter === "pro"
          ? "Pro Revenue (Test)"
          : "Free Plan Revenue";

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const data = await api.admin.overview();
      setOverview(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load admin overview."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.admin
      .overview()
      .then((data) => {
        if (!active) return;
        setOverview(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load admin overview."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = query.trim().toLowerCase();
    if (!q) return overview.users;
    return overview.users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.plan.toLowerCase().includes(q)
    );
  }, [overview, query]);

  const handleToggleDisable = async (target: AdminUserItem) => {
    const nextDisabled = !target.isDisabled;
    setPendingUserId(target.id);

    // Optimistic update
    setOverview((prev) =>
      prev
        ? {
            ...prev,
            stats: {
              ...prev.stats,
              disabledUsers:
                prev.stats.disabledUsers + (nextDisabled ? 1 : -1),
            },
            users: prev.users.map((u) =>
              u.id === target.id ? { ...u, isDisabled: nextDisabled } : u
            ),
          }
        : prev
    );

    try {
      await api.admin.setUserDisabled(target.id, nextDisabled);
      toast({
        type: nextDisabled ? "info" : "success",
        title: nextDisabled ? "Account disabled" : "Account re-enabled",
        description: `${target.email} has been ${nextDisabled ? "disabled and sessions revoked" : "re-enabled"}.`,
      });
    } catch (err) {
      // Rollback
      void loadOverview();
      toast({
        type: "error",
        title: "Action failed",
        description:
          err instanceof Error ? err.message : "Could not update user status.",
      });
    } finally {
      setPendingUserId(null);
    }
  };

  return (
    <AppShell requireAdmin>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
            <ShieldCheck className="h-4 w-4" />
            Admin Control Panel
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Users &amp; Account Management
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="mt-6 flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
        </div>
      ) : error || !overview ? (
        <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          {error || "Could not load admin data."}
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/50 via-white to-white p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <p className="text-xs font-semibold text-slate-600">
                    {revenueCardTitle}
                  </p>
                  {selectedPlanFilter !== "all" ? (
                    <button
                      type="button"
                      onClick={() => setSelectedPlanFilter("all")}
                      className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-200"
                    >
                      Show All
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setShowRevenue((prev) => !prev)}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-indigo-600"
                  title={showRevenue ? "Hide revenue" : "Reveal revenue"}
                  aria-label={showRevenue ? "Hide revenue" : "Reveal revenue"}
                >
                  {showRevenue ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <p className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
                {showRevenue
                  ? formatInr(activeRevenueBucket.revenuePaise)
                  : "₹•••••"}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {activeRevenueBucket.paymentsCount} payment(s) · MRR{" "}
                <strong className="text-slate-700">
                  {showRevenue
                    ? `${formatInr(activeRevenueBucket.mrrPaise)}/mo`
                    : "₹••••/mo"}
                </strong>
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">
                  Plan Breakdown
                </p>
                {selectedPlanFilter !== "all" ? (
                  <button
                    type="button"
                    onClick={() => setSelectedPlanFilter("all")}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline"
                  >
                    Reset
                  </button>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPlanFilter((prev) =>
                      prev === "business" ? "all" : "business"
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ring-1 ${
                    selectedPlanFilter === "business"
                      ? "bg-violet-600 text-white ring-violet-600 shadow-xs"
                      : "bg-violet-50 text-violet-700 ring-violet-200 hover:bg-violet-100"
                  }`}
                >
                  Business: {overview.stats.planBreakdown?.business ?? 0}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPlanFilter((prev) =>
                      prev === "pro" ? "all" : "pro"
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ring-1 ${
                    selectedPlanFilter === "pro"
                      ? "bg-indigo-600 text-white ring-indigo-600 shadow-xs"
                      : "bg-indigo-50 text-indigo-700 ring-indigo-200 hover:bg-indigo-100"
                  }`}
                >
                  Pro: {overview.stats.planBreakdown?.pro ?? 0}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPlanFilter((prev) =>
                      prev === "free" ? "all" : "free"
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ring-1 ${
                    selectedPlanFilter === "free"
                      ? "bg-slate-800 text-white ring-slate-800 shadow-xs"
                      : "bg-slate-100 text-slate-700 ring-slate-200 hover:bg-slate-200"
                  }`}
                >
                  Free: {overview.stats.planBreakdown?.free ?? 0}
                </button>
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500">
                Click a plan to filter revenue on the left
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">
                Paid Subscribers
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {overview.stats.paidUsers}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Pro &amp; Business accounts
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Total Users</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {overview.stats.totalUsers}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                All registered accounts
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">
                Disabled Accounts
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {overview.stats.disabledUsers}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Suspended by admin
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">
                Websites / Runs
              </p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {overview.stats.totalWebsites} / {overview.stats.totalRuns}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Monitored sites &amp; total audits
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <h2 className="text-base font-bold text-slate-900">
                Registered Accounts ({filteredUsers.length})
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  placeholder="Search by name, email, or plan…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-4 py-3 font-semibold">User</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Plan</th>
                    <th className="px-4 py-3 font-semibold">Websites</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Joined</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    const busy = pendingUserId === u.id;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-900">{u.name}</p>
                          <p className="text-[11px] text-slate-500">{u.email}</p>
                        </td>
                        <td className="px-4 py-3.5 capitalize text-slate-700">
                          {u.role}
                        </td>
                        <td className="px-4 py-3.5">
                          <PlanBadge plan={u.plan} />
                        </td>
                        <td className="px-4 py-3.5 font-medium text-slate-700">
                          {u.websitesCount}
                        </td>
                        <td className="px-4 py-3.5">
                          {u.isDisabled ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700 ring-1 ring-rose-200">
                              <Ban className="h-3 w-3" /> Disabled
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200">
                              <CheckCircle2 className="h-3 w-3" /> Active
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-500">
                          {formatRelativeDate(u.createdAt)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {isSelf ? (
                            <span className="text-[11px] text-slate-400">
                              Current Admin
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleDisable(u)}
                              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                                u.isDisabled
                                  ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              }`}
                            >
                              {busy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : null}
                              {u.isDisabled ? "Enable" : "Disable"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
