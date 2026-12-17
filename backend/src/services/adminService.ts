import { PLANS } from "../config/plans";
import { UserModel, serializeUser, type IUser } from "../data/models/User";
import { WebsiteModel } from "../data/models/Website";
import { AuditRunModel } from "../data/models/AuditRun";
import { BillingEventModel } from "../data/models/BillingEvent";
import { authService } from "./authService";
import { AppError } from "../utils/errors";

export const adminService = {
  async getUsersOverview() {
    const [users, websiteCounts, totalRuns, paymentAgg] = await Promise.all([
      UserModel.find().sort({ createdAt: -1 }),
      WebsiteModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: "$userId", count: { $sum: 1 } } },
      ]),
      AuditRunModel.countDocuments(),
      BillingEventModel.aggregate<{
        _id: "free" | "pro" | "business";
        revenuePaise: number;
        paymentsCount: number;
      }>([
        {
          $match: {
            event: {
              $in: [
                "payment.captured",
                "payment.succeeded",
                "subscription.charged",
              ],
            },
            status: "active",
          },
        },
        {
          $group: {
            _id: "$plan",
            revenuePaise: { $sum: { $ifNull: ["$amount", 0] } },
            paymentsCount: { $sum: 1 },
          },
        },
      ]),
    ]);

    const countMap = new Map<string, number>();
    let totalWebsites = 0;
    for (const row of websiteCounts) {
      countMap.set(String(row._id), row.count);
      totalWebsites += row.count;
    }

    const planBreakdown = { free: 0, pro: 0, business: 0 };
    const mrrByPlan = { free: 0, pro: 0, business: 0 };
    for (const u of users) {
      planBreakdown[u.plan] += 1;
      if (!u.isDisabled && u.subscriptionStatus === "active") {
        mrrByPlan[u.plan] += PLANS[u.plan].pricePaise;
      }
    }

    const revenueByPlan = {
      free: { revenuePaise: 0, paymentsCount: 0, mrrPaise: mrrByPlan.free },
      pro: { revenuePaise: 0, paymentsCount: 0, mrrPaise: mrrByPlan.pro },
      business: {
        revenuePaise: 0,
        paymentsCount: 0,
        mrrPaise: mrrByPlan.business,
      },
    };

    let totalRevenuePaise = 0;
    let successfulPaymentsCount = 0;
    for (const row of paymentAgg) {
      if (row._id && row._id in revenueByPlan) {
        revenueByPlan[row._id].revenuePaise = row.revenuePaise;
        revenueByPlan[row._id].paymentsCount = row.paymentsCount;
      }
      totalRevenuePaise += row.revenuePaise;
      successfulPaymentsCount += row.paymentsCount;
    }

    const estimatedMrrPaise =
      mrrByPlan.free + mrrByPlan.pro + mrrByPlan.business;

    const serializedUsers = users.map((u) => ({
      id: String(u._id),
      name: u.name,
      email: u.email,
      role: u.role,
      plan: u.plan,
      subscriptionStatus: u.subscriptionStatus,
      isDisabled: u.isDisabled,
      websitesCount: countMap.get(String(u._id)) ?? 0,
      createdAt: u.createdAt.toISOString(),
    }));

    return {
      stats: {
        totalUsers: users.length,
        disabledUsers: users.filter((u) => u.isDisabled).length,
        paidUsers: users.filter((u) => u.plan !== "free").length,
        totalWebsites,
        totalRuns,
        planBreakdown,
        totalRevenuePaise,
        successfulPaymentsCount,
        estimatedMrrPaise,
        revenueByPlan: {
          all: {
            revenuePaise: totalRevenuePaise,
            paymentsCount: successfulPaymentsCount,
            mrrPaise: estimatedMrrPaise,
          },
          ...revenueByPlan,
        },
      },
      users: serializedUsers,
    };
  },

  async setUserDisabled(
    adminUser: IUser,
    targetUserId: string,
    isDisabled: boolean
  ) {
    if (String(adminUser._id) === targetUserId) {
      throw new AppError(
        "Administrators cannot disable their own account.",
        400,
        "CANNOT_DISABLE_SELF"
      );
    }

    const target = await UserModel.findById(targetUserId);
    if (!target) {
      throw new AppError("User not found.", 404, "USER_NOT_FOUND");
    }

    target.isDisabled = isDisabled;
    await target.save();

    if (isDisabled) {
      await authService.revokeAllUserSessions(String(target._id));
    }

    return {
      user: serializeUser(target),
      message: isDisabled
        ? `Account ${target.email} disabled and all sessions revoked.`
        : `Account ${target.email} re-enabled.`,
    };
  },
};
