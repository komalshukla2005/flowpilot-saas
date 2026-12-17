import mongoose, { type Document, Schema, Types } from "mongoose";
import type { AuditRunStatus } from "./Website";

export interface CrawledPageSummary {
  url: string;
  statusCode: number;
  responseTimeMs: number;
  pageSizeBytes: number;
  title?: string;
  hasMetaDescription: boolean;
  h1Count: number;
  imagesTotal: number;
  imagesMissingAlt: number;
  internalLinksCount: number;
}

export interface AuditIssue {
  category: "seo" | "performance" | "accessibility" | "technical";
  severity: "high" | "medium" | "low";
  code: string;
  title: string;
  description: string;
  affectedUrl?: string;
}

export interface CoreWebVitals {
  source: "pagespeed" | "mock";
  lcpMs: number;
  cls: number;
  inpMs: number;
  performanceScore: number;
}

export interface AuditReport {
  overallScore: number;
  categoryScores: {
    seo: number;
    performance: number;
    accessibility: number;
    technical: number;
  };
  summary: {
    isHttps: boolean;
    homepageStatusCode: number;
    avgResponseTimeMs: number;
    avgPageSizeBytes: number;
    pagesCrawled: number;
    hasRobotsTxt: boolean;
    hasSitemapXml: boolean;
    hasStructuredData: boolean;
    internalLinksSample: string[];
  };
  coreWebVitals?: CoreWebVitals;
  pages: CrawledPageSummary[];
  issues: AuditIssue[];
}

export interface AiSuggestionItem {
  category: "seo" | "speed" | "accessibility" | "content";
  priority: "high" | "medium" | "low";
  title: string;
  action: string;
  expectedImpact: string;
}

export interface AiSuggestions {
  provider: string;
  model: string;
  generatedAt: string;
  executiveSummary: string;
  items: AiSuggestionItem[];
}

export interface IAuditRun extends Document {
  websiteId: Types.ObjectId;
  userId: Types.ObjectId;
  idempotencyKey: string;
  status: AuditRunStatus;
  trigger: "scheduled" | "manual";
  priority: number;
  attempts: number;
  startedAt?: Date | null;
  completedAt?: Date | null;
  durationMs?: number | null;
  errorMessage?: string | null;
  report?: AuditReport | null;
  aiSuggestions?: AiSuggestions | null;
  aiError?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const auditRunSchema = new Schema<IAuditRun>(
  {
    websiteId: {
      type: Schema.Types.ObjectId,
      ref: "Website",
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      enum: ["queued", "running", "completed", "failed"],
      default: "queued",
      index: true,
    },
    trigger: {
      type: String,
      enum: ["scheduled", "manual"],
      default: "scheduled",
    },
    priority: { type: Number, default: 0 },
    attempts: { type: Number, default: 0 },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    durationMs: { type: Number, default: null },
    errorMessage: { type: String, default: null },
    report: { type: Schema.Types.Mixed, default: null },
    aiSuggestions: { type: Schema.Types.Mixed, default: null },
    aiError: { type: String, default: null },
  },
  { timestamps: true }
);

auditRunSchema.index({ websiteId: 1, createdAt: -1 });

export const AuditRunModel = mongoose.model<IAuditRun>(
  "AuditRun",
  auditRunSchema
);

export function serializeAuditRun(run: IAuditRun) {
  return {
    id: String(run._id),
    websiteId: String(run.websiteId),
    status: run.status,
    trigger: run.trigger,
    priority: run.priority,
    attempts: run.attempts,
    startedAt: run.startedAt ? run.startedAt.toISOString() : null,
    completedAt: run.completedAt ? run.completedAt.toISOString() : null,
    durationMs: run.durationMs ?? null,
    errorMessage: run.errorMessage ?? null,
    report: run.report ?? null,
    aiSuggestions: run.aiSuggestions ?? null,
    aiError: run.aiError ?? null,
    createdAt: run.createdAt.toISOString(),
  };
}
