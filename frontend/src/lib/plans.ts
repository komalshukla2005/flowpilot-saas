import type { AuditSchedule, PlanId } from "@/types";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  priceInr: number;
  priceLabel: string;
  tagline: string;
  maxWebsites: number | null; // null = unlimited
  maxWebsitesLabel: string;
  shortestSchedule: AuditSchedule;
  shortestScheduleLabel: string;
  allowedSchedules: AuditSchedule[];
  aiSuggestions: boolean;
  priorityQueue: boolean;
  highlighted?: boolean;
  features: string[];
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    priceInr: 0,
    priceLabel: "₹0",
    tagline: "Monitor a single live website with daily technical audits.",
    maxWebsites: 1,
    maxWebsitesLabel: "1 website",
    shortestSchedule: "daily",
    shortestScheduleLabel: "Daily",
    allowedSchedules: ["daily"],
    aiSuggestions: false,
    priorityQueue: false,
    features: [
      "Up to 1 active website",
      "Daily scheduled audits",
      "Homepage + 5 internal pages crawl",
      "Structured JSON audit & score (0–100)",
      "Run history & issue breakdown",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceInr: 999,
    priceLabel: "₹999",
    tagline: "For growing teams needing hourly checks and AI recommendations.",
    maxWebsites: 10,
    maxWebsitesLabel: "10 websites",
    shortestSchedule: "hourly",
    shortestScheduleLabel: "Hourly",
    allowedSchedules: ["daily", "hourly"],
    aiSuggestions: true,
    priorityQueue: false,
    highlighted: true,
    features: [
      "Up to 10 active websites",
      "Hourly or daily schedules",
      "Gemini AI suggestions (SEO, speed, a11y, content)",
      "Automatic retry with backoff",
      "Full historical audit comparison",
    ],
  },
  business: {
    id: "business",
    name: "Business",
    priceInr: 2999,
    priceLabel: "₹2,999",
    tagline: "High-frequency monitoring with priority queue execution.",
    maxWebsites: null,
    maxWebsitesLabel: "Unlimited websites",
    shortestSchedule: "every_15m",
    shortestScheduleLabel: "Every 15 min",
    allowedSchedules: ["daily", "hourly", "every_15m"],
    aiSuggestions: true,
    priorityQueue: true,
    features: [
      "Unlimited active websites",
      "Every 15 min, hourly, or daily schedules",
      "Gemini AI suggestions on every run",
      "Priority execution in background queue",
      "Graceful downgrade protection",
    ],
  },
};

export const PLAN_LIST: PlanDefinition[] = [
  PLANS.free,
  PLANS.pro,
  PLANS.business,
];

export const SCHEDULE_OPTIONS: Array<{
  value: AuditSchedule;
  label: string;
  minPlan: PlanId;
}> = [
  { value: "daily", label: "Daily (every 24h)", minPlan: "free" },
  { value: "hourly", label: "Hourly (every 1h)", minPlan: "pro" },
  { value: "every_15m", label: "Every 15 minutes", minPlan: "business" },
];

export function isScheduleAllowed(
  plan: PlanId,
  schedule: AuditSchedule
): boolean {
  return PLANS[plan].allowedSchedules.includes(schedule);
}

export function formatScheduleLabel(schedule: AuditSchedule): string {
  switch (schedule) {
    case "daily":
      return "Daily";
    case "hourly":
      return "Hourly";
    case "every_15m":
      return "Every 15 min";
    default:
      return schedule;
  }
}

export function formatBytes(bytes?: number | null): string {
  if (bytes == null || Number.isNaN(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeDate(iso?: string | null): string {
  if (!iso) return "Never";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diffMs = Date.now() - date.getTime();
  const absSec = Math.floor(Math.abs(diffMs) / 1000);
  const future = diffMs < 0;

  if (absSec < 45) return future ? "in a few sec" : "just now";
  const min = Math.floor(absSec / 60);
  if (min < 60) return future ? `in ${min}m` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return future ? `in ${hr}h` : `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 7) return future ? `in ${days}d` : `${days}d ago`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
