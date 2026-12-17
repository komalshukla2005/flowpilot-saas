"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Edit3,
  ExternalLink,
  Globe,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmModal } from "@/components/ConfirmModal";
import { RunStatusBadge, ScoreBadge } from "@/components/ScoreVisuals";
import { WebsiteModal } from "@/components/WebsiteModal";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { api } from "@/lib/api";
import { PLANS, formatRelativeDate, formatScheduleLabel } from "@/lib/plans";
import type { AuditSchedule, Website } from "@/types";

export default function DashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [websites, setWebsites] = useState<Website[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Website | null>(null);
  const [deletingSite, setDeletingSite] = useState<Website | null>(null);
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});

  const fetchWebsites = useCallback(async () => {
    setError(null);
    try {
      const data = await api.websites.list();
      setWebsites(data.websites);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load websites."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.websites
      .list()
      .then((data) => {
        if (!active) return;
        setWebsites(data.websites);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load websites."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const hasInProgressAudit = useMemo(
    () =>
      websites.some(
        (w) =>
          !w.id.startsWith("temp-") &&
          (w.lastRunStatus === "queued" || w.lastRunStatus === "running")
      ),
    [websites]
  );

  useEffect(() => {
    if (!hasInProgressAudit) return;
    const timer = setInterval(() => {
      void fetchWebsites();
    }, 3000);
    return () => clearInterval(timer);
  }, [hasInProgressAudit, fetchWebsites]);

  const planDef = PLANS[user?.plan ?? "free"];
  const activeCount = useMemo(
    () => websites.filter((w) => w.isActive).length,
    [websites]
  );
  const atLimit =
    planDef.maxWebsites !== null && activeCount >= planDef.maxWebsites;

  const avgScore = useMemo(() => {
    const scored = websites.filter((w) => typeof w.lastScore === "number");
    if (!scored.length) return null;
    const sum = scored.reduce((acc, w) => acc + (w.lastScore ?? 0), 0);
    return Math.round(sum / scored.length);
  }, [websites]);

  const handleSaveWebsite = async (values: {
    name: string;
    url: string;
    schedule: AuditSchedule;
  }) => {
    if (editingSite) {
      const updated = await api.websites.update(editingSite.id, {
        name: values.name,
        schedule: values.schedule,
      });
      setWebsites((prev) =>
        prev.map((w) => (w.id === editingSite.id ? updated.website : w))
      );
      toast({
        type: "success",
        title: "Website updated",
        description: `${values.name} schedule set to ${formatScheduleLabel(values.schedule)}.`,
      });
      return;
    }

    // Optimistic create item with temporary id
    const tempId = `temp-${Date.now()}`;
    const optimisticSite: Website = {
      id: tempId,
      userId: user?.id ?? "",
      name: values.name,
      url: values.url,
      schedule: values.schedule,
      isActive: true,
      lastRunStatus: "queued",
      lastScore: null,
      lastAuditedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    setWebsites((prev) => [optimisticSite, ...prev]);
    setPendingIds((prev) => ({ ...prev, [tempId]: true }));

    try {
      const { website } = await api.websites.create(values);
      setWebsites((prev) => prev.map((w) => (w.id === tempId ? website : w)));
      toast({
        type: "success",
        title: "Website added & queued",
        description: "Live domain verified. First background audit has been queued.",
      });
    } catch (err) {
      // Roll back optimistic insert
      setWebsites((prev) => prev.filter((w) => w.id !== tempId));
      throw err;
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[tempId];
        return next;
      });
    }
  };

  const handleToggleActive = async (site: Website) => {
    const nextState = !site.isActive;
    // Optimistic UI toggle
    setWebsites((prev) =>
      prev.map((w) =>
        w.id === site.id ? { ...w, isActive: nextState, pausedByDowngrade: false } : w
      )
    );
    setPendingIds((prev) => ({ ...prev, [site.id]: true }));

    try {
      const { website } = await api.websites.update(site.id, {
        isActive: nextState,
      });
      setWebsites((prev) => prev.map((w) => (w.id === site.id ? website : w)));
      toast({
        type: "info",
        title: nextState ? "Monitoring resumed" : "Monitoring paused",
        description: `${site.name} is now ${nextState ? "active" : "paused"}.`,
      });
    } catch (err) {
      // Roll back optimistic toggle
      setWebsites((prev) =>
        prev.map((w) => (w.id === site.id ? site : w))
      );
      toast({
        type: "error",
        title: "Could not update status",
        description:
          err instanceof Error ? err.message : "Plan limit or network error.",
      });
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[site.id];
        return next;
      });
    }
  };

  const handleTriggerAudit = async (site: Website) => {
    setPendingIds((prev) => ({ ...prev, [`run-${site.id}`]: true }));
    try {
      await api.websites.triggerAudit(site.id);
      setWebsites((prev) =>
        prev.map((w) =>
          w.id === site.id ? { ...w, lastRunStatus: "queued" } : w
        )
      );
      toast({
        type: "success",
        title: "Audit queued",
        description: `Background worker will crawl ${site.name} shortly.`,
      });
    } catch (err) {
      toast({
        type: "error",
        title: "Audit trigger failed",
        description: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[`run-${site.id}`];
        return next;
      });
    }
  };

  const executeDelete = async (site: Website) => {
    setPendingIds((prev) => ({ ...prev, [site.id]: true }));
    try {
      await api.websites.remove(site.id);
      setWebsites((prev) => prev.filter((w) => w.id !== site.id));
      setDeletingSite(null);
      toast({
        type: "info",
        title: "Website removed",
        description: `${site.name} was deleted.`,
      });
    } catch (err) {
      toast({
        type: "error",
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete.",
      });
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[site.id];
        return next;
      });
    }
  };

  return (
    <AppShell>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Monitored Websites
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Add real public websites to run scheduled technical audits and Gemini
            AI analyses.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchWebsites()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingSite(null);
              setModalOpen(true);
            }}
            disabled={atLimit}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Add Website
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Active Websites</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-slate-900">
              {activeCount}
              <span className="text-sm font-medium text-slate-400">
                {" "}
                / {planDef.maxWebsites ?? "∞"}
              </span>
            </span>
            <span className="text-xs font-semibold text-indigo-600 capitalize">
              {planDef.name} Plan
            </span>
          </div>
          {atLimit ? (
            <Link
              href="/dashboard/billing"
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
            >
              Limit reached — Upgrade plan
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Average Health Score
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-slate-900">
              {avgScore == null ? "—" : `${avgScore} / 100`}
            </span>
            <span className="text-xs text-slate-500">Latest runs</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Fastest Schedule &amp; AI
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-xl font-bold text-slate-900">
              {planDef.shortestScheduleLabel}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                planDef.aiSuggestions
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {planDef.aiSuggestions ? "AI Enabled" : "Audit Only"}
            </span>
          </div>
        </div>
      </div>

      {error ? (
        <div className="mt-6 flex flex-col items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5 text-rose-800">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Could not load websites</p>
              <p className="text-xs text-rose-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchWebsites()}
            className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="h-5 w-40 rounded bg-slate-200" />
              <div className="mt-2 h-3.5 w-64 rounded bg-slate-100" />
              <div className="mt-8 h-8 w-full rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : websites.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Globe className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-bold text-slate-900">
            No websites monitored yet
          </h2>
          <p className="mt-1 max-w-sm text-sm text-slate-500">
            Add your first live website URL to start scheduled background audits
            and get actionable performance insights.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingSite(null);
              setModalOpen(true);
            }}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Add Your First Website
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {websites.map((site) => {
            const isTemp = site.id.startsWith("temp-");
            const isBusy = Boolean(pendingIds[site.id]);
            const isTriggering = Boolean(pendingIds[`run-${site.id}`]);

            return (
              <div
                key={site.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-xs transition ${
                  site.isActive
                    ? "border-slate-200 hover:border-indigo-200"
                    : "border-slate-200/80 bg-slate-50/70 opacity-85"
                } ${isTemp ? "animate-pulse" : ""}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link
                          href={isTemp ? "#" : `/dashboard/websites/${site.id}`}
                          className="truncate text-base font-bold text-slate-900 hover:text-indigo-600"
                        >
                          {site.name}
                        </Link>
                        {!site.isActive ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-800">
                            Paused
                          </span>
                        ) : null}
                      </div>
                      <a
                        href={site.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-xs text-slate-500 hover:text-indigo-600"
                      >
                        <span className="truncate">{site.url}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </div>
                    <ScoreBadge score={site.lastScore} />
                  </div>

                  {site.pausedByDowngrade ? (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">
                      Paused automatically after plan downgrade. Upgrade your plan
                      to resume monitoring.
                    </div>
                  ) : null}

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {formatScheduleLabel(site.schedule)}
                    </span>
                    <RunStatusBadge status={site.lastRunStatus} />
                    <span className="text-slate-400">
                      Last run: {formatRelativeDate(site.lastAuditedAt)}
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isTemp || isBusy}
                      onClick={() => void handleToggleActive(site)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      title={site.isActive ? "Pause monitoring" : "Resume monitoring"}
                    >
                      {site.isActive ? (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                          Pause
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                          Resume
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isTemp || isTriggering || !site.isActive}
                      onClick={() => void handleTriggerAudit(site)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5 text-indigo-600" />
                      {isTriggering ? "Queuing…" : "Run now"}
                    </button>

                    <button
                      type="button"
                      disabled={isTemp}
                      onClick={() => {
                        setEditingSite(site);
                        setModalOpen(true);
                      }}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 disabled:opacity-50"
                      aria-label="Edit website"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={isTemp || isBusy}
                      onClick={() => setDeletingSite(site)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      aria-label="Delete website"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <Link
                    href={isTemp ? "#" : `/dashboard/websites/${site.id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    View Report
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <WebsiteModal
        open={modalOpen}
        plan={user?.plan ?? "free"}
        editingWebsite={editingSite}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSaveWebsite}
      />

      <ConfirmModal
        open={Boolean(deletingSite)}
        title={`Delete "${deletingSite?.name ?? ""}"?`}
        description="This permanently removes the website and all saved audit reports from your workspace."
        confirmLabel="Delete Website"
        cancelLabel="Cancel"
        loading={Boolean(deletingSite && pendingIds[deletingSite.id])}
        onCancel={() => setDeletingSite(null)}
        onConfirm={() => {
          if (deletingSite) void executeDelete(deletingSite);
        }}
      />
    </AppShell>
  );
}
