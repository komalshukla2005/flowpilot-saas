import type { Request, Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middlewares/auth";
import { billingService } from "../services/billingService";

const planEnum = z.enum(["free", "pro", "business"]);

const checkoutSchema = z.object({
  plan: planEnum,
});

const verifySchema = z.object({
  plan: planEnum,
  mode: z.enum(["razorpay", "mock"]),
  razorpay_order_id: z.string().optional(),
  razorpay_payment_id: z.string().optional(),
  razorpay_signature: z.string().optional(),
  mockPaymentToken: z.string().optional(),
  simulateFailure: z.boolean().optional(),
});

export const billingController = {
  async getSubscription(req: AuthenticatedRequest, res: Response) {
    const summary = await billingService.getSummary(req.user!);
    res.json(summary);
  },

  async createCheckout(req: AuthenticatedRequest, res: Response) {
    const { plan } = checkoutSchema.parse(req.body);
    const session = await billingService.createCheckout(req.user!, plan);
    res.json(session);
  },

  async verifyPayment(req: AuthenticatedRequest, res: Response) {
    const parsed = verifySchema.parse(req.body);
    const result = await billingService.verifyPayment(req.user!, parsed);
    res.json(result);
  },

  async cancelSubscription(req: AuthenticatedRequest, res: Response) {
    const result = await billingService.cancelSubscription(req.user!);
    res.json(result);
  },

  async handleWebhook(req: Request, res: Response) {
    const rzpSig = req.get("x-razorpay-signature");
    const fpSig = req.get("x-flowpilot-signature");
    const signature = rzpSig || fpSig || "";
    const provider = rzpSig ? "razorpay" : "mock";
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body || {}));

    const result = await billingService.handleWebhook(
      rawBody,
      signature,
      provider
    );
    res.json({ received: true, ...result });
  },
};
