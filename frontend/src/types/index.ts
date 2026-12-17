export type UserRole = "user" | "admin";

export type PlanId = "free" | "pro" | "business";

export type AuditSchedule = "daily" | "hourly" | "every_15m";

export type SubscriptionStatus =
  | "active"
  | "past_due"
  | "cancelled"
  | "incomplete";

export type AuditRunStatus = "queued" | "running" | "completed" | "failed";

export type IssueSeverity = "high" | "medium" | "low";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isDisabled: boolean;
  plan: PlanId;
  subscriptionStatus: SubscriptionStatus;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  createdAt: string;
}

export interface Website {
  id: string;
  userId: string;
  name: string;
  url: string;
  schedule: AuditSchedule;
  isActive: boolean;
  pausedByDowngrade?: boolean;
  lastAuditedAt?: string | null;
  lastScore?: number | null;
  lastRunStatus?: AuditRunStatus | null;
  nextRunAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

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
  severity: IssueSeverity;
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

export interface AuditRun {
  id: string;
  websiteId: string;
  status: AuditRunStatus;
  trigger: "scheduled" | "manual";
  priority: number;
  attempts: number;
  startedAt?: string | null;
  completedAt?: string | null;
  durationMs?: number | null;
  errorMessage?: string | null;
  report?: AuditReport | null;
  aiSuggestions?: AiSuggestions | null;
  aiError?: string | null;
  createdAt: string;
}

export interface BillingCheckoutResponse {
  mode: "razorpay" | "mock";
  plan: PlanId;
  orderId?: string;
  amount?: number;
  currency?: string;
  razorpayKeyId?: string;
  mockPaymentToken?: string;
  message?: string;
}

export interface SubscriptionSummary {
  plan: PlanId;
  status: SubscriptionStatus;
  provider: "razorpay" | "mock" | "none";
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd: boolean;
  usage: {
    activeWebsites: number;
    totalWebsites: number;
    maxWebsites: number | null;
  };
  history: Array<{
    id: string;
    event: string;
    plan: PlanId;
    amount?: number;
    currency?: string;
    status: string;
    createdAt: string;
  }>;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  plan: PlanId;
  subscriptionStatus: SubscriptionStatus;
  isDisabled: boolean;
  websitesCount: number;
  createdAt: string;
}

export interface PlanRevenueBucket {
  revenuePaise: number;
  paymentsCount: number;
  mrrPaise: number;
}

export interface AdminOverview {
  stats: {
    totalUsers: number;
    disabledUsers: number;
    paidUsers: number;
    totalWebsites: number;
    totalRuns: number;
    planBreakdown: {
      free: number;
      pro: number;
      business: number;
    };
    totalRevenuePaise: number;
    successfulPaymentsCount: number;
    estimatedMrrPaise: number;
    revenueByPlan?: {
      all: PlanRevenueBucket;
      business: PlanRevenueBucket;
      pro: PlanRevenueBucket;
      free: PlanRevenueBucket;
    };
  };
  users: AdminUserItem[];
}
