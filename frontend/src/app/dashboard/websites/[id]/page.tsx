"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Gauge,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Shield,
  Sparkles,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  RunStatusBadge,
  ScoreBadge,
  ScoreRing,
  SeverityBadge,
} from "@/components/ScoreVisuals";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { api } from "@/lib/api";
import {
  PLANS,
  formatBytes,
  formatRelativeDate,
  formatScheduleLabel,
} from "@/lib/plans";
import type { AuditRun, IssueSeverity, Website } from "@/types";

function WebsiteDetailContent() {
  const params = useParams<{ id: string }>();
  const siteId = params?.id;
  const { user } = useAuth();
  const { toast } = useToast();

  const [website, setWebsite] = useState<Website | null>(null);
  const [runs, setRuns] = useState<AuditRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<IssueSeverity | "all">(
    "all"
  );
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!siteId) return;
    setError(null);
    try {
      const data = await api.websites.get(siteId);
      setWebsite(data.website);
      setRuns(data.runs);
      setSelectedRunId((prev) => {
        if (prev && data.runs.some((r) => r.id === prev)) return prev;
        return data.runs[0]?.id ?? null;
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load website details."
      );
    } finally {
      setLoading(false);
    }
  }, [siteId]);

  useEffect(() => {
    if (!siteId) return;
    let active = true;
    api.websites
      .get(siteId)
      .then((data) => {
        if (!active) return;
        setWebsite(data.website);
        setRuns(data.runs);
        setError(null);
        setSelectedRunId((prev) => {
          if (prev && data.runs.some((r) => r.id === prev)) return prev;
          return data.runs[0]?.id ?? null;
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load website details."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [siteId]);

  // Auto-poll every 4s while any run is queued or running
  const hasActiveRun = useMemo(
    () => runs.some((r) => r.status === "queued" || r.status === "running"),
    [runs]
  );

  useEffect(() => {
    if (!hasActiveRun) return;
    const timer = setInterval(() => {
      void loadData();
    }, 4000);
    return () => clearInterval(timer);
  }, [hasActiveRun, loadData]);

  const selectedRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null,
    [runs, selectedRunId]
  );

  const filteredIssues = useMemo(() => {
    const all = selectedRun?.report?.issues ?? [];
    if (severityFilter === "all") return all;
    return all.filter((i) => i.severity === severityFilter);
  }, [selectedRun, severityFilter]);

  const handleRunNow = async () => {
    if (!siteId) return;
    setTriggering(true);
    try {
      const res = await api.websites.triggerAudit(siteId);
      setRuns((prev) => [res.run, ...prev]);
      setSelectedRunId(res.run.id);
      toast({
        type: "success",
        title: "Background audit queued",
        description: "This page will refresh automatically when the run finishes.",
      });
    } catch (err) {
      toast({
        type: "error",
        title: "Could not trigger audit",
        description: err instanceof Error ? err.message : "Try again shortly.",
      });
    } finally {
      setTriggering(false);
    }
  };

  const planDef = PLANS[user?.plan ?? "free"];

  return (
    <AppShell>
      <Link
        href="/dashboard"
        className="group inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50/60 hover:text-indigo-700"
      >
        <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
        Back to Websites
      </Link>

      {loading ? (
        <div className="mt-6 flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
        </div>
      ) : error || !website ? (
        <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
          <p className="font-semibold">Unable to load website</p>
          <p className="mt-1 text-xs">{error || "Website not found."}</p>
        </div>
      ) : (
        <div className="mt-4 space-y-6">
          {/* Site Header Card */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold text-slate-900">
                  {website.name}
                </h1>
                <RunStatusBadge status={website.lastRunStatus} />
                {!website.isActive ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    Paused
                  </span>
                ) : null}
              </div>
              <a
                href={website.url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-sm text-indigo-600 hover:underline"
              >
                {website.url}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  Schedule: {formatScheduleLabel(website.schedule)}
                </span>
                <span>Last audited: {formatRelativeDate(website.lastAuditedAt)}</span>
                {website.nextRunAt ? (
                  <span>Next run: {formatRelativeDate(website.nextRunAt)}</span>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void loadData()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${hasActiveRun ? "animate-spin text-indigo-600" : ""}`}
                />
                Refresh
              </button>
              <button
                type="button"
                disabled={triggering || !website.isActive}
                onClick={() => void handleRunNow()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
              >
                {triggering ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                Run Audit Now
              </button>
            </div>
          </div>

          {/* Selected Run Report Section */}
          {!selectedRun ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <FileText className="mx-auto h-8 w-8 text-slate-400" />
              <h2 className="mt-3 text-base font-bold text-slate-900">
                No audit runs yet
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Trigger an audit now or wait for the next scheduled background job.
              </p>
            </div>
          ) : selectedRun.status === "queued" || selectedRun.status === "running" ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-indigo-200 bg-indigo-50/60 p-10 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
              <h2 className="mt-3 text-base font-bold text-indigo-950">
                Background Audit {selectedRun.status === "queued" ? "Queued" : "In Progress"}
              </h2>
              <p className="mt-1 max-w-md text-xs text-indigo-800">
                FlowPilot&apos;s background worker is crawling the homepage and up to
                5 internal pages, checking technical signals, and generating your
                score. This view updates automatically.
              </p>
            </div>
          ) : selectedRun.status === "failed" ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6">
              <div className="flex items-start gap-3">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div>
                  <h2 className="text-base font-bold text-rose-900">
                    Audit Run Failed
                  </h2>
                  <p className="mt-1 text-sm text-rose-800">
                    {selectedRun.errorMessage ||
                      "The target website timed out or blocked the crawler."}
                  </p>
                  <p className="mt-2 text-xs text-rose-700">
                    Attempts: {selectedRun.attempts} · Recorded{" "}
                    {formatRelativeDate(selectedRun.completedAt || selectedRun.createdAt)}
                  </p>
                </div>
              </div>
            </div>
          ) : selectedRun.report ? (
            <>
              {/* Score Overview + Category Breakdown */}
              <div className="grid gap-6 lg:grid-cols-3">
                <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-6">
                  <ScoreRing
                    score={selectedRun.report.overallScore}
                    size={132}
                    label="Overall"
                  />
                  <p className="mt-3 text-xs text-slate-500">
                    Audited {formatRelativeDate(selectedRun.completedAt)} ·{" "}
                    {selectedRun.report.summary.pagesCrawled} page(s) crawled
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                    Category Scores &amp; Technical Signals
                  </h2>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {(
                      [
                        ["SEO", selectedRun.report.categoryScores.seo],
                        ["Performance", selectedRun.report.categoryScores.performance],
                        [
                          "Accessibility",
                          selectedRun.report.categoryScores.accessibility,
                        ],
                        ["Technical", selectedRun.report.categoryScores.technical],
                      ] as const
                    ).map(([label, val]) => (
                      <div key={label}>
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="text-slate-700">{label}</span>
                          <span className="text-slate-900">{val} / 100</span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              val >= 80
                                ? "bg-emerald-500"
                                : val >= 50
                                  ? "bg-amber-500"
                                  : "bg-rose-500"
                            }`}
                            style={{ width: `${Math.max(4, Math.min(100, val))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Quick Technical Badges */}
                  <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {[
                      { label: "HTTPS", ok: selectedRun.report.summary.isHttps },
                      {
                        label: "robots.txt",
                        ok: selectedRun.report.summary.hasRobotsTxt,
                      },
                      {
                        label: "sitemap.xml",
                        ok: selectedRun.report.summary.hasSitemapXml,
                      },
                      {
                        label: "schema.org",
                        ok: selectedRun.report.summary.hasStructuredData,
                      },
                    ].map((sig) => (
                      <div
                        key={sig.label}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                          sig.ok
                            ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                            : "border-rose-200 bg-rose-50/70 text-rose-800"
                        }`}
                      >
                        {sig.ok ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0" />
                        )}
                        {sig.label}
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <span>
                      Status:{" "}
                      <strong className="text-slate-900">
                        HTTP {selectedRun.report.summary.homepageStatusCode}
                      </strong>
                    </span>
                    <span>
                      Avg Response:{" "}
                      <strong className="text-slate-900">
                        {selectedRun.report.summary.avgResponseTimeMs} ms
                      </strong>
                    </span>
                    <span>
                      Avg Size:{" "}
                      <strong className="text-slate-900">
                        {formatBytes(selectedRun.report.summary.avgPageSizeBytes)}
                      </strong>
                    </span>
                    {selectedRun.report.coreWebVitals ? (
                      <span className="inline-flex items-center gap-1">
                        <Gauge className="h-3.5 w-3.5 text-indigo-500" />
                        CWV LCP:{" "}
                        <strong className="text-slate-900">
                          {(selectedRun.report.coreWebVitals.lcpMs / 1000).toFixed(1)}s
                        </strong>
                        <span className="text-[10px] text-slate-400">
                          ({selectedRun.report.coreWebVitals.source})
                        </span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* AI Suggestions Panel */}
              <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/60 via-white to-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        AI Optimization Suggestions
                      </h2>
                      <p className="text-xs text-slate-500">
                        Generated from the structured JSON audit report (not raw HTML).
                      </p>
                    </div>
                  </div>
                  {selectedRun.aiSuggestions ? (
                    <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-[11px] font-semibold text-indigo-700">
                      {selectedRun.aiSuggestions.provider} ·{" "}
                      {selectedRun.aiSuggestions.model}
                    </span>
                  ) : null}
                </div>

                {!planDef.aiSuggestions ? (
                  <div className="mt-4 flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
                    <div className="flex items-start gap-3">
                      <Lock className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          AI suggestions require Pro or Business plan
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">
                          Upgrade to unlock prioritized SEO, speed, accessibility,
                          and content recommendations powered by Gemini AI.
                        </p>
                      </div>
                    </div>
                    <Link
                      href="/dashboard/billing"
                      className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Upgrade to Pro
                    </Link>
                  </div>
                ) : selectedRun.aiSuggestions ? (
                  <div className="mt-4 space-y-4">
                    <p className="rounded-xl border border-indigo-100 bg-white p-4 text-sm leading-relaxed text-slate-700">
                      {selectedRun.aiSuggestions.executiveSummary}
                    </p>
                    <div className="grid gap-3 md:grid-cols-2">
                      {selectedRun.aiSuggestions.items.map((item, idx) => (
                        <div
                          key={`${item.title}-${idx}`}
                          className="rounded-xl border border-slate-200 bg-white p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                              {item.category}
                            </span>
                            <SeverityBadge severity={item.priority} />
                          </div>
                          <h3 className="mt-2 text-sm font-bold text-slate-900">
                            {item.title}
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            {item.action}
                          </p>
                          <p className="mt-2 text-[11px] font-medium text-emerald-700">
                            Impact: {item.expectedImpact}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : selectedRun.aiError ? (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    AI step unavailable for this run: {selectedRun.aiError}
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-slate-500">
                    No AI suggestions recorded for this run.
                  </p>
                )}
              </div>

              {/* Issues List */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Detected Issues ({selectedRun.report.issues.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Actionable findings across crawled pages.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(["all", "high", "medium", "low"] as const).map((sev) => (
                      <button
                        key={sev}
                        type="button"
                        onClick={() => setSeverityFilter(sev)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition ${
                          severityFilter === sev
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {sev}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredIssues.length === 0 ? (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-800">
                    <Shield className="h-4 w-4" />
                    No issues found in this filter!
                  </div>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100">
                    {filteredIssues.map((issue, i) => (
                      <div
                        key={`${issue.code}-${i}`}
                        className="flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-start"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <SeverityBadge severity={issue.severity} />
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium uppercase text-slate-600">
                              {issue.category}
                            </span>
                            <span className="text-sm font-semibold text-slate-900">
                              {issue.title}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-600">
                            {issue.description}
                          </p>
                          {issue.affectedUrl ? (
                            <p className="mt-1 truncate text-[11px] font-mono text-slate-400">
                              {issue.affectedUrl}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Crawled Pages Table */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-bold text-slate-900">
                  Crawled Pages ({selectedRun.report.pages.length})
                </h2>
                <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="px-4 py-3 font-semibold">Page URL</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold">Latency</th>
                        <th className="px-4 py-3 font-semibold">Size</th>
                        <th className="px-4 py-3 font-semibold">H1</th>
                        <th className="px-4 py-3 font-semibold">Missing Alt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {selectedRun.report.pages.map((p) => (
                        <tr key={p.url} className="hover:bg-slate-50/70">
                          <td className="max-w-xs truncate px-4 py-3.5 font-medium text-slate-800">
                            {p.url}
                            {p.title ? (
                              <span className="mt-0.5 block truncate text-[11px] font-normal text-slate-500">
                                {p.title}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-700">
                            {p.statusCode}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">
                            {p.responseTimeMs} ms
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">
                            {formatBytes(p.pageSizeBytes)}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">
                            {p.h1Count}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">
                            {p.imagesMissingAlt} / {p.imagesTotal}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}

          {/* Run History Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900">
              Run History ({runs.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Click any run to inspect its saved audit report and AI suggestions.
            </p>
            {runs.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">No runs recorded yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-4 py-3 font-semibold">Started</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Score</th>
                      <th className="px-4 py-3 font-semibold">Trigger</th>
                      <th className="px-4 py-3 font-semibold">Duration</th>
                      <th className="px-4 py-3 font-semibold">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {runs.map((run) => {
                      const active = run.id === selectedRun?.id;
                      return (
                        <tr
                          key={run.id}
                          onClick={() => setSelectedRunId(run.id)}
                          className={`cursor-pointer transition ${
                            active
                              ? "bg-indigo-50/70 shadow-[inset_3px_0_0_0_#4f46e5]"
                              : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="whitespace-nowrap px-4 py-3.5 font-semibold text-slate-800">
                            {formatRelativeDate(run.startedAt || run.createdAt)}
                          </td>
                          <td className="px-4 py-3.5">
                            <RunStatusBadge status={run.status} />
                          </td>
                          <td className="px-4 py-3.5">
                            <ScoreBadge score={run.report?.overallScore ?? null} />
                          </td>
                          <td className="px-4 py-3.5 capitalize text-slate-700">
                            {run.trigger}
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">
                            {run.durationMs != null
                              ? `${(run.durationMs / 1000).toFixed(1)}s`
                              : "—"}
                          </td>
                          <td className="max-w-xs truncate px-4 py-3.5 text-slate-600">
                            {run.errorMessage
                              ? run.errorMessage
                              : run.status === "queued"
                                ? "Waiting for worker…"
                                : run.status === "running"
                                  ? "Crawling site…"
                                  : run.aiSuggestions
                                    ? "Report + AI ready"
                                    : "Report saved"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function WebsiteDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
        </div>
      }
    >
      <WebsiteDetailContent />
    </Suspense>
  );
}
