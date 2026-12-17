import {
  PLANS,
  computeNextRunAt,
  isScheduleAllowedForPlan,
  type AuditSchedule,
} from "../config/plans";
import type { IUser } from "../data/models/User";
import { WebsiteModel, serializeWebsite } from "../data/models/Website";
import { AuditRunModel, serializeAuditRun } from "../data/models/AuditRun";
import { enqueueAuditRun } from "../jobs/auditWorker";
import { AppError } from "../utils/errors";
import { validateLivePublicWebsiteUrl } from "../utils/urlValidator";

export const websiteService = {
  async listForUser(user: IUser) {
    const sites = await WebsiteModel.find({ userId: user._id }).sort({
      createdAt: -1,
    });
    return sites.map(serializeWebsite);
  },

  async getDetailForUser(user: IUser, websiteId: string) {
    const site = await WebsiteModel.findOne({
      _id: websiteId,
      userId: user._id,
    });
    if (!site) {
      throw new AppError("Website not found.", 404, "WEBSITE_NOT_FOUND");
    }

    const runs = await AuditRunModel.find({ websiteId: site._id })
      .sort({ createdAt: -1 })
      .limit(30);

    return {
      website: serializeWebsite(site),
      runs: runs.map(serializeAuditRun),
    };
  },

  async createForUser(
    user: IUser,
    input: { name: string; url: string; schedule: AuditSchedule }
  ) {
    const planCfg = PLANS[user.plan];

    // Server-side plan enforcement: schedule limit
    if (!isScheduleAllowedForPlan(user.plan, input.schedule)) {
      throw new AppError(
        `Your ${planCfg.name} plan does not allow the "${input.schedule}" schedule. Shortest allowed is ${planCfg.shortestSchedule}.`,
        403,
        "SCHEDULE_NOT_ALLOWED"
      );
    }

    // Server-side plan enforcement: active website count limit
    if (planCfg.maxWebsites !== null) {
      const activeCount = await WebsiteModel.countDocuments({
        userId: user._id,
        isActive: true,
      });
      if (activeCount >= planCfg.maxWebsites) {
        throw new AppError(
          `Your ${planCfg.name} plan allows up to ${planCfg.maxWebsites} active website(s). Upgrade your plan to monitor more sites.`,
          403,
          "WEBSITE_LIMIT_REACHED"
        );
      }
    }

    // Validate syntax, DNS resolution, SSRF safety, and live HTTP reachability
    const { normalizedUrl } = await validateLivePublicWebsiteUrl(input.url);

    const duplicate = await WebsiteModel.findOne({
      userId: user._id,
      url: normalizedUrl,
    });
    if (duplicate) {
      throw new AppError(
        "You are already monitoring this website URL.",
        409,
        "WEBSITE_EXISTS"
      );
    }

    const website = await WebsiteModel.create({
      userId: user._id,
      name: input.name.trim(),
      url: normalizedUrl,
      schedule: input.schedule,
      isActive: true,
      pausedByDowngrade: false,
      lastRunStatus: "queued",
      nextRunAt: computeNextRunAt(input.schedule),
    });

    // Enqueue first background audit immediately (never inside request handler)
    await enqueueAuditRun({
      website,
      user,
      trigger: "manual",
    });

    return serializeWebsite(website);
  },

  async updateForUser(
    user: IUser,
    websiteId: string,
    input: Partial<{ name: string; schedule: AuditSchedule; isActive: boolean }>
  ) {
    const site = await WebsiteModel.findOne({
      _id: websiteId,
      userId: user._id,
    });
    if (!site) {
      throw new AppError("Website not found.", 404, "WEBSITE_NOT_FOUND");
    }

    const planCfg = PLANS[user.plan];

    if (input.schedule !== undefined) {
      if (!isScheduleAllowedForPlan(user.plan, input.schedule)) {
        throw new AppError(
          `Your ${planCfg.name} plan does not allow the "${input.schedule}" schedule. Upgrade to unlock faster schedules.`,
          403,
          "SCHEDULE_NOT_ALLOWED"
        );
      }
      site.schedule = input.schedule;
      site.nextRunAt = computeNextRunAt(input.schedule);
    }

    if (input.isActive !== undefined && input.isActive !== site.isActive) {
      if (input.isActive && planCfg.maxWebsites !== null) {
        const activeCount = await WebsiteModel.countDocuments({
          userId: user._id,
          isActive: true,
        });
        if (activeCount >= planCfg.maxWebsites) {
          throw new AppError(
            `Active website limit (${planCfg.maxWebsites}) reached for your ${planCfg.name} plan. Pause another site or upgrade.`,
            403,
            "WEBSITE_LIMIT_REACHED"
          );
        }
      }
      site.isActive = input.isActive;
      if (input.isActive) {
        site.pausedByDowngrade = false;
        site.nextRunAt = computeNextRunAt(site.schedule);
      }
    }

    if (input.name !== undefined) {
      site.name = input.name.trim();
    }

    await site.save();
    return serializeWebsite(site);
  },

  async deleteForUser(user: IUser, websiteId: string) {
    const site = await WebsiteModel.findOneAndDelete({
      _id: websiteId,
      userId: user._id,
    });
    if (!site) {
      throw new AppError("Website not found.", 404, "WEBSITE_NOT_FOUND");
    }
    await AuditRunModel.deleteMany({ websiteId: site._id });
    return { message: "Website and its audit history deleted." };
  },

  async triggerManualAudit(user: IUser, websiteId: string) {
    const site = await WebsiteModel.findOne({
      _id: websiteId,
      userId: user._id,
    });
    if (!site) {
      throw new AppError("Website not found.", 404, "WEBSITE_NOT_FOUND");
    }
    if (!site.isActive) {
      throw new AppError(
        "Resume monitoring on this website before triggering an audit.",
        400,
        "WEBSITE_PAUSED"
      );
    }

    const activeRun = await AuditRunModel.findOne({
      websiteId: site._id,
      status: { $in: ["queued", "running"] },
    });
    if (activeRun) {
      return {
        run: serializeAuditRun(activeRun),
        message: "An audit is already queued or running for this website.",
      };
    }

    const run = await enqueueAuditRun({
      website: site,
      user,
      trigger: "manual",
    });

    return {
      run: serializeAuditRun(run),
      message: "Background audit queued.",
    };
  },
};
