import Razorpay from "razorpay";
import { env } from "../config/env";
import {
  PLANS,
  clampScheduleForPlan,
  computeNextRunAt,
  type PlanId,
} from "../config/plans";
import {
  UserModel,
  type IUser,
  type SubscriptionStatus,
} from "../data/models/User";
import { WebsiteModel } from "../data/models/Website";
import { BillingEventModel } from "../data/models/BillingEvent";
import { AppError } from "../utils/errors";
import { hmacSha256, randomToken, timingSafeEqualHex } from "../utils/crypto";

export interface CheckoutSession {
  mode: "razorpay" | "mock";
  plan: PlanId;
  orderId?: string;
  amount: number;
  currency: string;
  razorpayKeyId?: string;
  mockPaymentToken?: string;
  message?: string;
}

export interface BillingProvider {
  readonly mode: "razorpay" | "mock";
  createCheckout(user: IUser, plan: PlanId): Promise<CheckoutSession>;
  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean;
}

class RazorpayBillingProvider implements BillingProvider {
  readonly mode = "razorpay" as const;
  private client: Razorpay;

  constructor(keyId: string, keySecret: string) {
    this.client = new Razorpay({ key_id: keyId, key_secret: keySecret });
  }

  async createCheckout(user: IUser, plan: PlanId): Promise<CheckoutSession> {
    const planCfg = PLANS[plan];
    if (plan === "free") {
      return {
        mode: "razorpay",
        plan,
        amount: 0,
        currency: planCfg.currency,
        message: "No payment required for Free plan.",
      };
    }

    const order = await this.client.orders.create({
      amount: planCfg.pricePaise,
      currency: planCfg.currency,
      receipt: `fp_${String(user._id).slice(-8)}_${Date.now()}`,
      notes: {
        userId: String(user._id),
        plan,
      },
    });

    return {
      mode: "razorpay",
      plan,
      orderId: order.id,
      amount: Number(order.amount),
      currency: order.currency,
      razorpayKeyId: env.razorpayKeyId,
    };
  }

  verifyCheckoutSignature(
    orderId: string,
    paymentId: string,
    signature: string
  ): boolean {
    const expected = hmacSha256(
      `${orderId}|${paymentId}`,
      env.razorpayKeySecret
    );
    return timingSafeEqualHex(expected, signature);
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
    if (!signature) return false;
    const expected = hmacSha256(rawBody, env.razorpayWebhookSecret);
    return timingSafeEqualHex(expected, signature);
  }
}

class MockBillingProvider implements BillingProvider {
  readonly mode = "mock" as const;

  async createCheckout(user: IUser, plan: PlanId): Promise<CheckoutSession> {
    const planCfg = PLANS[plan];
    const nonce = randomToken(12);
    const payload = `${String(user._id)}:${plan}:${nonce}`;
    const sig = hmacSha256(payload, env.razorpayWebhookSecret);
    return {
      mode: "mock",
      plan,
      amount: planCfg.pricePaise,
      currency: planCfg.currency,
      mockPaymentToken: `${payload}:${sig}`,
      message:
        "Mock Billing Provider active (set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET for live Razorpay Test Mode).",
    };
  }

  verifyMockToken(token: string, userId: string, plan: PlanId): boolean {
    const parts = token.split(":");
    if (parts.length !== 4) return false;
    const [tokUserId, tokPlan, nonce, sig] = parts;
    if (tokUserId !== userId || tokPlan !== plan) return false;
    const expected = hmacSha256(
      `${tokUserId}:${tokPlan}:${nonce}`,
      env.razorpayWebhookSecret
    );
    return timingSafeEqualHex(expected, sig);
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
    if (!signature) return false;
    const expected = hmacSha256(rawBody, env.razorpayWebhookSecret);
    return timingSafeEqualHex(expected, signature);
  }
}

function getBillingProvider(): {
  provider: BillingProvider;
  razorpay?: RazorpayBillingProvider;
  mock: MockBillingProvider;
} {
  const mock = new MockBillingProvider();
  if (env.razorpayKeyId && env.razorpayKeySecret) {
    const razorpay = new RazorpayBillingProvider(
      env.razorpayKeyId,
      env.razorpayKeySecret
    );
    return { provider: razorpay, razorpay, mock };
  }
  return { provider: mock, mock };
}

/**
 * Applies a subscription plan change and enforces downgrade limits cleanly:
 * - Never deletes user websites or audit history.
 * - Keeps the most recently created `maxWebsites` active sites running.
 * - Automatically pauses excess active sites (`pausedByDowngrade: true`).
 * - Clamps schedules on remaining active sites to the new plan's shortest allowed interval.
 */
export async function syncSubscriptionState(input: {
  userId: string;
  plan: PlanId;
  status: SubscriptionStatus;
  provider: "razorpay" | "mock" | "none";
  eventId: string;
  eventName: string;
  amount?: number;
  currency?: string;
  rawPayload?: Record<string, unknown>;
  keepExistingPlanOnFailure?: boolean;
}) {
  // Idempotent webhook event guard
  const existingEvent = await BillingEventModel.findOne({
    eventId: input.eventId,
  });
  if (existingEvent) {
    return { deduplicated: true, pausedCount: 0 };
  }

  const user = await UserModel.findById(input.userId);
  if (!user) {
    throw new AppError("User not found for billing event.", 404, "USER_NOT_FOUND");
  }

  await BillingEventModel.create({
    userId: user._id,
    eventId: input.eventId,
    provider: input.provider === "none" ? "mock" : input.provider,
    event: input.eventName,
    plan: input.plan,
    amount: input.amount,
    currency: input.currency || "INR",
    status: input.status,
    rawPayload: input.rawPayload,
  });

  if (input.keepExistingPlanOnFailure) {
    user.subscriptionStatus = input.status;
    await user.save();
    return { deduplicated: false, pausedCount: 0 };
  }

  const targetPlan = input.plan;
  user.plan = targetPlan;
  user.subscriptionStatus = input.status;
  user.billingProvider = targetPlan === "free" ? "none" : input.provider;
  user.cancelAtPeriodEnd = input.status === "cancelled";
  user.currentPeriodEnd =
    targetPlan === "free"
      ? null
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await user.save();

  // Enforce downgrade website quota + schedule clamping
  const targetCfg = PLANS[targetPlan];
  const activeSites = await WebsiteModel.find({
    userId: user._id,
    isActive: true,
  }).sort({ createdAt: -1 });

  let pausedCount = 0;

  if (
    targetCfg.maxWebsites !== null &&
    activeSites.length > targetCfg.maxWebsites
  ) {
    const toKeep = activeSites.slice(0, targetCfg.maxWebsites);
    const toPause = activeSites.slice(targetCfg.maxWebsites);
    pausedCount = toPause.length;

    await WebsiteModel.updateMany(
      { _id: { $in: toPause.map((s) => s._id) } },
      { $set: { isActive: false, pausedByDowngrade: true } }
    );

    // Clamp schedules on kept active sites
    for (const site of toKeep) {
      const clamped = clampScheduleForPlan(targetPlan, site.schedule);
      if (clamped !== site.schedule) {
        site.schedule = clamped;
        site.nextRunAt = computeNextRunAt(clamped);
        await site.save();
      }
    }
  } else {
    // Still clamp schedules on active sites if moving e.g. Business -> Pro
    for (const site of activeSites) {
      const clamped = clampScheduleForPlan(targetPlan, site.schedule);
      if (clamped !== site.schedule) {
        site.schedule = clamped;
        site.nextRunAt = computeNextRunAt(clamped);
        await site.save();
      }
    }
  }

  return { deduplicated: false, pausedCount };
}

async function findUserOrFail(id: unknown): Promise<IUser> {
  const doc = await UserModel.findById(id);
  if (!doc) throw new AppError("User not found.", 404, "USER_NOT_FOUND");
  return doc;
}

export const billingService = {
  async getSummary(user: IUser) {
    const planCfg = PLANS[user.plan];
    const [activeWebsites, totalWebsites, history] = await Promise.all([
      WebsiteModel.countDocuments({ userId: user._id, isActive: true }),
      WebsiteModel.countDocuments({ userId: user._id }),
      BillingEventModel.find({ userId: user._id })
        .sort({ createdAt: -1 })
        .limit(20),
    ]);

    return {
      plan: user.plan,
      status: user.subscriptionStatus,
      provider: user.billingProvider,
      currentPeriodEnd: user.currentPeriodEnd
        ? user.currentPeriodEnd.toISOString()
        : null,
      cancelAtPeriodEnd: user.cancelAtPeriodEnd,
      usage: {
        activeWebsites,
        totalWebsites,
        maxWebsites: planCfg.maxWebsites,
      },
      history: history.map((h) => ({
        id: String(h._id),
        event: h.event,
        plan: h.plan,
        amount: h.amount,
        currency: h.currency,
        status: h.status,
        createdAt: h.createdAt.toISOString(),
      })),
    };
  },

  async createCheckout(user: IUser, plan: PlanId) {
    const { provider } = getBillingProvider();
    return provider.createCheckout(user, plan);
  },

  async verifyPayment(
    user: IUser,
    input: {
      plan: PlanId;
      mode: "razorpay" | "mock";
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
      mockPaymentToken?: string;
      simulateFailure?: boolean;
    }
  ) {
    const { razorpay, mock } = getBillingProvider();

    // Free downgrade does not require payment
    if (input.plan === "free") {
      const { pausedCount } = await syncSubscriptionState({
        userId: String(user._id),
        plan: "free",
        status: "active",
        provider: "none",
        eventId: `downgrade_${String(user._id)}_${Date.now()}`,
        eventName: "plan.changed",
        amount: 0,
      });
      const updatedUser = await findUserOrFail(user._id);
      const summary = await this.getSummary(updatedUser);
      return {
        message:
          pausedCount > 0
            ? `Downgraded to Free. ${pausedCount} excess website(s) were safely paused.`
            : "Switched to the Free plan.",
        subscription: summary,
      };
    }

    if (input.mode === "razorpay") {
      if (
        !razorpay ||
        !input.razorpay_order_id ||
        !input.razorpay_payment_id ||
        !input.razorpay_signature
      ) {
        throw new AppError(
          "Missing Razorpay payment verification parameters.",
          400,
          "INVALID_PAYMENT_PAYLOAD"
        );
      }

      const valid = razorpay.verifyCheckoutSignature(
        input.razorpay_order_id,
        input.razorpay_payment_id,
        input.razorpay_signature
      );
      if (!valid) {
        throw new AppError(
          "Razorpay payment signature verification failed.",
          400,
          "INVALID_SIGNATURE"
        );
      }

      await syncSubscriptionState({
        userId: String(user._id),
        plan: input.plan,
        status: "active",
        provider: "razorpay",
        eventId: `rzp_pay_${input.razorpay_payment_id}`,
        eventName: "payment.captured",
        amount: PLANS[input.plan].pricePaise,
        rawPayload: {
          orderId: input.razorpay_order_id,
          paymentId: input.razorpay_payment_id,
        },
      });
    } else {
      if (
        !input.mockPaymentToken ||
        !mock.verifyMockToken(
          input.mockPaymentToken,
          String(user._id),
          input.plan
        )
      ) {
        throw new AppError(
          "Invalid mock payment token.",
          400,
          "INVALID_MOCK_TOKEN"
        );
      }

      // Emit a real HMAC-signed webhook payload and verify it through the exact same webhook handler
      const webhookPayload = JSON.stringify({
        eventId: `mock_evt_${randomToken(8)}`,
        event: input.simulateFailure ? "payment.failed" : "payment.succeeded",
        userId: String(user._id),
        plan: input.plan,
        amount: PLANS[input.plan].pricePaise,
        currency: "INR",
      });
      const signature = hmacSha256(webhookPayload, env.razorpayWebhookSecret);
      await this.handleWebhook(Buffer.from(webhookPayload), signature, "mock");
    }

    const updatedUser = await findUserOrFail(user._id);
    const summary = await this.getSummary(updatedUser);
    return {
      message: input.simulateFailure
        ? "Simulated payment failure synced via webhook (plan unchanged)."
        : `Subscription synced to ${PLANS[input.plan].name} plan.`,
      subscription: summary,
    };
  },

  async cancelSubscription(user: IUser) {
    if (user.plan === "free") {
      throw new AppError("You are already on the Free plan.", 400, "ALREADY_FREE");
    }

    const { pausedCount } = await syncSubscriptionState({
      userId: String(user._id),
      plan: "free",
      status: "cancelled",
      provider: user.billingProvider === "razorpay" ? "razorpay" : "mock",
      eventId: `cancel_${String(user._id)}_${Date.now()}`,
      eventName: "subscription.cancelled",
      amount: 0,
    });

    const updatedUser = await findUserOrFail(user._id);
    const summary = await this.getSummary(updatedUser);
    return {
      message:
        pausedCount > 0
          ? `Subscription cancelled. Moved to Free plan and paused ${pausedCount} excess website(s).`
          : "Subscription cancelled and reverted to Free plan.",
      subscription: summary,
    };
  },

  /**
   * Verifies webhook signature authenticity (Razorpay or Mock HMAC-SHA256)
   * and syncs subscription state idempotently.
   */
  async handleWebhook(
    rawBody: Buffer,
    signature: string,
    providerType: "razorpay" | "mock"
  ) {
    const { provider } = getBillingProvider();
    const isValid = provider.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      throw new AppError(
        "Webhook signature verification failed.",
        401,
        "INVALID_WEBHOOK_SIGNATURE"
      );
    }

    const parsed = JSON.parse(rawBody.toString("utf8")) as Record<string, unknown>;

    // Normalize both Razorpay native webhook format and Mock webhook format
    const eventName = String(parsed.event || "unknown");
    let eventId = String(parsed.eventId || "");
    let userId = String(parsed.userId || "");
    let plan = (parsed.plan as PlanId | undefined) || "free";
    let amount = typeof parsed.amount === "number" ? parsed.amount : undefined;

    // Razorpay native payload extraction (payload.payment.entity.notes)
    const rzpPayload = parsed.payload as
      | {
          payment?: {
            entity?: {
              id?: string;
              amount?: number;
              notes?: { userId?: string; plan?: PlanId };
            };
          };
          subscription?: {
            entity?: {
              id?: string;
              notes?: { userId?: string; plan?: PlanId };
            };
          };
        }
      | undefined;

    if (rzpPayload?.payment?.entity) {
      const entity = rzpPayload.payment.entity;
      eventId = eventId || `rzp_${eventName}_${entity.id || Date.now()}`;
      userId = userId || entity.notes?.userId || "";
      plan = entity.notes?.plan || plan;
      amount = entity.amount ?? amount;
    } else if (rzpPayload?.subscription?.entity) {
      const entity = rzpPayload.subscription.entity;
      eventId = eventId || `rzp_${eventName}_${entity.id || Date.now()}`;
      userId = userId || entity.notes?.userId || "";
      plan = entity.notes?.plan || plan;
    }

    if (!userId) {
      return { ignored: true, reason: "Missing userId in webhook metadata" };
    }
    if (!eventId) {
      eventId = `wh_${hmacSha256(rawBody, "id").slice(0, 20)}`;
    }

    switch (eventName) {
      case "payment.captured":
      case "payment.succeeded":
      case "subscription.charged":
      case "subscription.activated":
        return syncSubscriptionState({
          userId,
          plan,
          status: "active",
          provider: providerType,
          eventId,
          eventName,
          amount,
          rawPayload: parsed,
        });

      case "plan.changed":
      case "subscription.updated":
        return syncSubscriptionState({
          userId,
          plan,
          status: "active",
          provider: providerType,
          eventId,
          eventName,
          amount,
          rawPayload: parsed,
        });

      case "subscription.cancelled":
        return syncSubscriptionState({
          userId,
          plan: "free",
          status: "cancelled",
          provider: providerType,
          eventId,
          eventName,
          amount: 0,
          rawPayload: parsed,
        });

      case "payment.failed":
        return syncSubscriptionState({
          userId,
          plan,
          status: "past_due",
          provider: providerType,
          eventId,
          eventName,
          amount,
          rawPayload: parsed,
          keepExistingPlanOnFailure: true,
        });

      default:
        return { ignored: true, event: eventName };
    }
  },
};
