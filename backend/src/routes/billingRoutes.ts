import { Router } from "express";
import { billingController } from "../controllers/billingController";
import { requireAuth } from "../middlewares/auth";
import { asyncHandler } from "../utils/errors";

export const billingRouter = Router();

billingRouter.get(
  "/subscription",
  requireAuth,
  asyncHandler(billingController.getSubscription)
);
billingRouter.post(
  "/checkout",
  requireAuth,
  asyncHandler(billingController.createCheckout)
);
billingRouter.post(
  "/verify",
  requireAuth,
  asyncHandler(billingController.verifyPayment)
);
billingRouter.post(
  "/cancel",
  requireAuth,
  asyncHandler(billingController.cancelSubscription)
);
