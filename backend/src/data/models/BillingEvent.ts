import mongoose, { type Document, Schema, Types } from "mongoose";
import type { PlanId } from "../../config/plans";

export interface IBillingEvent extends Document {
  userId: Types.ObjectId;
  eventId: string;
  provider: "razorpay" | "mock";
  event: string;
  plan: PlanId;
  amount?: number;
  currency?: string;
  status: string;
  rawPayload?: Record<string, unknown>;
  createdAt: Date;
}

const billingEventSchema = new Schema<IBillingEvent>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    eventId: { type: String, required: true, unique: true, index: true },
    provider: { type: String, enum: ["razorpay", "mock"], required: true },
    event: { type: String, required: true },
    plan: { type: String, enum: ["free", "pro", "business"], required: true },
    amount: { type: Number },
    currency: { type: String, default: "INR" },
    status: { type: String, required: true },
    rawPayload: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

billingEventSchema.index({ userId: 1, createdAt: -1 });

export const BillingEventModel = mongoose.model<IBillingEvent>(
  "BillingEvent",
  billingEventSchema
);
