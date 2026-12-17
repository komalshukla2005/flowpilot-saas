export type PlanId = "free" | "pro" | "business";
export type AuditSchedule = "daily" | "hourly" | "every_15m";

export interface PlanConfig {
  id: PlanId;
  name: string;
  pricePaise: number; // INR in paise (Razorpay standard)
  currency: "INR";
  maxWebsites: number | null; // null = unlimited
  shortestSchedule: AuditSchedule;
  allowedSchedules: AuditSchedule[];
  aiSuggestions: boolean;
  jobPriority: number; // Higher executes first in Agenda queue
}

export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: "free",
    name: "Free",
    pricePaise: 0,
    currency: "INR",
    maxWebsites: 1,
    shortestSchedule: "daily",
    allowedSchedules: ["daily"],
    aiSuggestions: false,
    jobPriority: 0,
  },
  pro: {
    id: "pro",
    name: "Pro",
    pricePaise: 99900, // ₹999
    currency: "INR",
    maxWebsites: 10,
    shortestSchedule: "hourly",
    allowedSchedules: ["daily", "hourly"],
    aiSuggestions: true,
    jobPriority: 10,
  },
  business: {
    id: "business",
    name: "Business",
    pricePaise: 299900, // ₹2,999
    currency: "INR",
    maxWebsites: null,
    shortestSchedule: "every_15m",
    allowedSchedules: ["daily", "hourly", "every_15m"],
    aiSuggestions: true,
    jobPriority: 20,
  },
};

export const SCHEDULE_INTERVAL_MS: Record<AuditSchedule, number> = {
  daily: 24 * 60 * 60 * 1000,
  hourly: 60 * 60 * 1000,
  every_15m: 15 * 60 * 1000,
};

export function isScheduleAllowedForPlan(
  plan: PlanId,
  schedule: AuditSchedule
): boolean {
  return PLANS[plan].allowedSchedules.includes(schedule);
}

export function clampScheduleForPlan(
  plan: PlanId,
  schedule: AuditSchedule
): AuditSchedule {
  if (isScheduleAllowedForPlan(plan, schedule)) return schedule;
  return PLANS[plan].shortestSchedule;
}

export function computeNextRunAt(
  schedule: AuditSchedule,
  fromDate: Date = new Date()
): Date {
  return new Date(fromDate.getTime() + SCHEDULE_INTERVAL_MS[schedule]);
}

/**
 * Computes a deterministic schedule window key (floor to schedule interval)
 * so overlapping scheduler ticks produce the same idempotency key.
 */
export function computeScheduleWindowKey(
  schedule: AuditSchedule,
  now: Date = new Date()
): string {
  const intervalMs = SCHEDULE_INTERVAL_MS[schedule];
  const bucketStart = Math.floor(now.getTime() / intervalMs) * intervalMs;
  return new Date(bucketStart).toISOString();
}
