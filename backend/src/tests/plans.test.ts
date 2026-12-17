import { describe, expect, it } from "vitest";
import {
  PLANS,
  clampScheduleForPlan,
  computeScheduleWindowKey,
  isScheduleAllowedForPlan,
} from "../config/plans";

describe("Subscription Plan Limits & Schedule Enforcement", () => {
  it("enforces exact plan website caps and AI gates", () => {
    expect(PLANS.free.maxWebsites).toBe(1);
    expect(PLANS.free.aiSuggestions).toBe(false);
    expect(PLANS.pro.maxWebsites).toBe(10);
    expect(PLANS.pro.aiSuggestions).toBe(true);
    expect(PLANS.business.maxWebsites).toBeNull();
    expect(PLANS.business.aiSuggestions).toBe(true);
    expect(PLANS.business.jobPriority).toBeGreaterThan(PLANS.pro.jobPriority);
    expect(PLANS.pro.jobPriority).toBeGreaterThan(PLANS.free.jobPriority);
  });

  it("blocks disallowed schedules per plan", () => {
    expect(isScheduleAllowedForPlan("free", "daily")).toBe(true);
    expect(isScheduleAllowedForPlan("free", "hourly")).toBe(false);
    expect(isScheduleAllowedForPlan("free", "every_15m")).toBe(false);

    expect(isScheduleAllowedForPlan("pro", "hourly")).toBe(true);
    expect(isScheduleAllowedForPlan("pro", "every_15m")).toBe(false);

    expect(isScheduleAllowedForPlan("business", "every_15m")).toBe(true);
  });

  it("clamps schedules cleanly on plan downgrade", () => {
    expect(clampScheduleForPlan("free", "every_15m")).toBe("daily");
    expect(clampScheduleForPlan("pro", "every_15m")).toBe("hourly");
    expect(clampScheduleForPlan("pro", "daily")).toBe("daily");
  });

  it("produces identical idempotency window keys inside the same bucket", () => {
    const t1 = new Date("2026-12-16T10:02:00.000Z");
    const t2 = new Date("2026-12-16T10:14:59.000Z");
    const t3 = new Date("2026-12-16T10:15:00.000Z");

    expect(computeScheduleWindowKey("every_15m", t1)).toBe(
      computeScheduleWindowKey("every_15m", t2)
    );
    expect(computeScheduleWindowKey("every_15m", t1)).not.toBe(
      computeScheduleWindowKey("every_15m", t3)
    );
  });
});
