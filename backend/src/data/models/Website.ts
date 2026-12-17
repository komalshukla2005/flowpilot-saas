import mongoose, { type Document, Schema, Types } from "mongoose";
import type { AuditSchedule } from "../../config/plans";

export type AuditRunStatus = "queued" | "running" | "completed" | "failed";

export interface IWebsite extends Document {
  userId: Types.ObjectId;
  name: string;
  url: string;
  schedule: AuditSchedule;
  isActive: boolean;
  pausedByDowngrade: boolean;
  lastAuditedAt?: Date | null;
  lastScore?: number | null;
  lastRunStatus?: AuditRunStatus | null;
  nextRunAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const websiteSchema = new Schema<IWebsite>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    url: { type: String, required: true, trim: true },
    schedule: {
      type: String,
      enum: ["daily", "hourly", "every_15m"],
      default: "daily",
    },
    isActive: { type: Boolean, default: true },
    pausedByDowngrade: { type: Boolean, default: false },
    lastAuditedAt: { type: Date, default: null },
    lastScore: { type: Number, default: null },
    lastRunStatus: {
      type: String,
      enum: ["queued", "running", "completed", "failed", null],
      default: null,
    },
    nextRunAt: { type: Date, default: null },
  },
  { timestamps: true }
);

websiteSchema.index({ userId: 1, url: 1 }, { unique: true });
websiteSchema.index({ isActive: 1, nextRunAt: 1 });

export const WebsiteModel = mongoose.model<IWebsite>("Website", websiteSchema);

export function serializeWebsite(site: IWebsite) {
  return {
    id: String(site._id),
    userId: String(site.userId),
    name: site.name,
    url: site.url,
    schedule: site.schedule,
    isActive: site.isActive,
    pausedByDowngrade: site.pausedByDowngrade,
    lastAuditedAt: site.lastAuditedAt ? site.lastAuditedAt.toISOString() : null,
    lastScore: site.lastScore ?? null,
    lastRunStatus: site.lastRunStatus ?? null,
    nextRunAt: site.nextRunAt ? site.nextRunAt.toISOString() : null,
    createdAt: site.createdAt.toISOString(),
    updatedAt: site.updatedAt.toISOString(),
  };
}
