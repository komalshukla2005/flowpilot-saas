import mongoose, { type Document, Schema } from "mongoose";
import type { PlanId } from "../../config/plans";

export type UserRole = "user" | "admin";
export type SubscriptionStatus =
  | "active"
  | "past_due"
  | "cancelled"
  | "incomplete";

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isDisabled: boolean;
  plan: PlanId;
  subscriptionStatus: SubscriptionStatus;
  billingProvider: "razorpay" | "mock" | "none";
  currentPeriodEnd?: Date | null;
  cancelAtPeriodEnd: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    isDisabled: { type: Boolean, default: false, index: true },
    plan: {
      type: String,
      enum: ["free", "pro", "business"],
      default: "free",
    },
    subscriptionStatus: {
      type: String,
      enum: ["active", "past_due", "cancelled", "incomplete"],
      default: "active",
    },
    billingProvider: {
      type: String,
      enum: ["razorpay", "mock", "none"],
      default: "none",
    },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const UserModel = mongoose.model<IUser>("User", userSchema);

export function serializeUser(user: IUser) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    isDisabled: user.isDisabled,
    plan: user.plan,
    subscriptionStatus: user.subscriptionStatus,
    currentPeriodEnd: user.currentPeriodEnd
      ? user.currentPeriodEnd.toISOString()
      : null,
    cancelAtPeriodEnd: user.cancelAtPeriodEnd,
    createdAt: user.createdAt.toISOString(),
  };
}
