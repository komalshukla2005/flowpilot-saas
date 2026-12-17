"use client";

import React, { useState } from "react";
import { Globe, Loader2, Lock, X } from "lucide-react";
import { PLANS, SCHEDULE_OPTIONS, isScheduleAllowed } from "@/lib/plans";
import type { AuditSchedule, PlanId, Website } from "@/types";

interface WebsiteModalProps {
  open: boolean;
  plan: PlanId;
  editingWebsite?: Website | null;
  onClose: () => void;
  onSubmit: (values: {
    name: string;
    url: string;
    schedule: AuditSchedule;
  }) => Promise<void>;
}

export function WebsiteModal(props: WebsiteModalProps) {
  if (!props.open) return null;
  return (
    <WebsiteModalInner
      key={`${props.editingWebsite?.id ?? "new-website"}-${props.plan}`}
      plan={props.plan}
      editingWebsite={props.editingWebsite}
      onClose={props.onClose}
      onSubmit={props.onSubmit}
    />
  );
}

function WebsiteModalInner({
  plan,
  editingWebsite,
  onClose,
  onSubmit,
}: Omit<WebsiteModalProps, "open">) {
  const [name, setName] = useState(editingWebsite?.name ?? "");
  const [url, setUrl] = useState(editingWebsite?.url ?? "");
  const [schedule, setSchedule] = useState<AuditSchedule>(
    editingWebsite?.schedule ?? PLANS[plan].shortestSchedule
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedUrl = url.trim();

    if (!trimmedName) {
      setError("Please enter a website name.");
      return;
    }

    if (!editingWebsite) {
      try {
        const parsed = new URL(trimmedUrl);
        if (!["http:", "https:"].includes(parsed.protocol)) {
          setError("URL must start with https:// or http://");
          return;
        }
      } catch {
        setError("Enter a valid public URL, e.g. https://example.com");
        return;
      }
    }

    setSubmitting(true);
    try {
      await onSubmit({
        name: trimmedName,
        url: trimmedUrl,
        schedule,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save website.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {editingWebsite ? "Edit Website" : "Add Live Website"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {editingWebsite
                ? "Update the display name or background audit schedule."
                : "FlowPilot resolves the domain and performs a live reachability check before saving."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="site-name"
              className="block text-xs font-semibold text-slate-700"
            >
              Website Name
            </label>
            <input
              id="site-name"
              type="text"
              required
              placeholder="e.g. Acme Marketing Site"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div>
            <label
              htmlFor="site-url"
              className="block text-xs font-semibold text-slate-700"
            >
              Live Public URL
            </label>
            <div className="relative mt-1.5">
              <Globe className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="site-url"
                type="url"
                required
                disabled={Boolean(editingWebsite)}
                placeholder="https://example.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
            {!editingWebsite ? (
              <p className="mt-1 text-[11px] text-slate-500">
                Must be a real, reachable public website. Localhost and private IPs are blocked.
              </p>
            ) : null}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Audit Schedule
            </label>
            <div className="mt-2 grid gap-2">
              {SCHEDULE_OPTIONS.map((opt) => {
                const allowed = isScheduleAllowed(plan, opt.value);
                const selected = schedule === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!allowed}
                    onClick={() => setSchedule(opt.value)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                      selected
                        ? "border-indigo-600 bg-indigo-50/70 text-indigo-900 ring-1 ring-indigo-600"
                        : allowed
                          ? "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                          : "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400"
                    }`}
                  >
                    <span className="font-medium">{opt.label}</span>
                    {!allowed ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">
                        <Lock className="h-3 w-3" />
                        {opt.minPlan}+
                      </span>
                    ) : selected ? (
                      <span className="text-xs font-semibold text-indigo-600">
                        Selected
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {editingWebsite ? "Saving…" : "Validating URL…"}
                </>
              ) : editingWebsite ? (
                "Save Changes"
              ) : (
                "Add & Schedule"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
