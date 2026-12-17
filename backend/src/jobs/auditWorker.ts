import Agenda, { type Job } from "agenda";
import { env } from "../config/env";
import {
  PLANS,
  clampScheduleForPlan,
  computeNextRunAt,
  computeScheduleWindowKey,
} from "../config/plans";
import { AuditRunModel, type IAuditRun } from "../data/models/AuditRun";
import { UserModel, type IUser } from "../data/models/User";
import { WebsiteModel, type IWebsite } from "../data/models/Website";
import { auditService, TransientAuditError } from "../services/auditService";
import { aiService } from "../services/aiService";
import { randomToken } from "../utils/crypto";

const JOB_RUN_AUDIT = "run-website-audit";
const JOB_DISPATCH_SCHEDULED = "dispatch-scheduled-audits";
const MAX_RETRY_ATTEMPTS = 3;

let agendaInstance: Agenda | null = null;

function mapPriorityToAgendaLabel(planPriority: number): "highest" | "normal" | "low" {
  if (planPriority >= 20) return "highest"; // Business plan
  if (planPriority >= 10) return "normal"; // Pro plan
  return "low"; // Free plan
}

/**
 * Processes a single AuditRun idempotently and safely.
 * Exported so it can also be tested directly in unit/integration tests.
 */
export async function executeAuditRunById(runId: string): Promise<void> {
  // Atomic state transition prevents concurrent duplicate processing
  const run = await AuditRunModel.findOneAndUpdate(
    { _id: runId, status: { $in: ["queued", "running"] } },
    {
      $set: { status: "running", startedAt: new Date() },
      $inc: { attempts: 1 },
    },
    { new: true }
  );

  // Already completed or permanently failed -> idempotent no-op
  if (!run) {
    return;
  }

  const startMs = Date.now();
  const [website, owner] = await Promise.all([
    WebsiteModel.findById(run.websiteId),
    UserModel.findById(run.userId),
  ]);

  if (!website || !owner || owner.isDisabled) {
    run.status = "failed";
    run.completedAt = new Date();
    run.durationMs = Date.now() - startMs;
    run.errorMessage = "Website or owner account is no longer active.";
    await run.save();
    return;
  }

  // Enforce plan schedule limit even in background worker
  const enforcedSchedule = clampScheduleForPlan(owner.plan, website.schedule);
  if (enforcedSchedule !== website.schedule) {
    website.schedule = enforcedSchedule;
  }
  website.lastRunStatus = "running";
  await website.save();

  try {
    const report = await auditService.runLiveSiteAudit(website.url);

    // Save structured audit report FIRST before running AI step
    run.report = report;
    await run.save();

    // Run Gemini AI step ONLY on saved structured report & ONLY for Pro/Business
    const planCfg = PLANS[owner.plan];
    if (planCfg.aiSuggestions) {
      try {
        run.aiSuggestions = await aiService.generateSuggestions(
          website.url,
          report
        );
        run.aiError = null;
      } catch (aiErr) {
        // Keep audit report intact even if AI quota or network fails
        run.aiError =
          aiErr instanceof Error
            ? aiErr.message
            : "AI suggestion generation failed.";
      }
    }

    const finishedAt = new Date();
    run.status = "completed";
    run.completedAt = finishedAt;
    run.durationMs = Date.now() - startMs;
    run.errorMessage = null;
    await run.save();

    website.lastAuditedAt = finishedAt;
    website.lastScore = report.overallScore;
    website.lastRunStatus = "completed";
    website.nextRunAt = computeNextRunAt(website.schedule, finishedAt);
    await website.save();
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown error during website audit.";

    // Retry with exponential backoff on transient failures
    if (err instanceof TransientAuditError && run.attempts < MAX_RETRY_ATTEMPTS) {
      const backoffSeconds = Math.pow(3, run.attempts) * 5; // 15s, 45s
      run.status = "queued";
      run.errorMessage = `Transient error (attempt ${run.attempts}/${MAX_RETRY_ATTEMPTS}): ${message}. Retrying in ${backoffSeconds}s.`;
      await run.save();

      if (agendaInstance) {
        const retryJob = agendaInstance.create(JOB_RUN_AUDIT, {
          runId: String(run._id),
        });
        retryJob.priority(mapPriorityToAgendaLabel(run.priority));
        retryJob.schedule(new Date(Date.now() + backoffSeconds * 1000));
        await retryJob.save();
      }
      return;
    }

    // Permanent failure or retries exhausted — record cleanly, never crash worker
    const failedAt = new Date();
    run.status = "failed";
    run.completedAt = failedAt;
    run.durationMs = Date.now() - startMs;
    run.errorMessage = message;
    await run.save();

    website.lastRunStatus = "failed";
    website.nextRunAt = computeNextRunAt(website.schedule, failedAt);
    await website.save();
  }
}

export async function enqueueAuditRun(input: {
  website: IWebsite;
  user: IUser;
  trigger: "scheduled" | "manual";
}): Promise<IAuditRun> {
  const planCfg = PLANS[input.user.plan];
  const priority = planCfg.jobPriority;

  const idempotencyKey =
    input.trigger === "scheduled"
      ? `${String(input.website._id)}:sched:${computeScheduleWindowKey(
          input.website.schedule
        )}`
      : `${String(input.website._id)}:manual:${Date.now()}:${randomToken(4)}`;

  let run: IAuditRun;
  try {
    run = await AuditRunModel.create({
      websiteId: input.website._id,
      userId: input.user._id,
      idempotencyKey,
      status: "queued",
      trigger: input.trigger,
      priority,
      attempts: 0,
    });
  } catch (err) {
    // Idempotent guard: if scheduled window already exists, return existing run
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      const existing = await AuditRunModel.findOne({ idempotencyKey });
      if (existing) return existing;
    }
    throw err;
  }

  input.website.lastRunStatus = "queued";
  if (input.trigger === "scheduled") {
    input.website.nextRunAt = computeNextRunAt(input.website.schedule);
  }
  await input.website.save();

  if (agendaInstance) {
    const job = agendaInstance.create(JOB_RUN_AUDIT, {
      runId: String(run._id),
    });
    job.priority(mapPriorityToAgendaLabel(priority));
    job.unique({ "data.runId": String(run._id) });
    await job.save();
  }

  return run;
}

async function dispatchDueScheduledAudits(): Promise<void> {
  const now = new Date();
  const dueSites = await WebsiteModel.find({
    isActive: true,
    $or: [{ nextRunAt: { $lte: now } }, { nextRunAt: null }],
  }).limit(50);

  for (const site of dueSites) {
    const owner = await UserModel.findById(site.userId);
    if (!owner || owner.isDisabled) continue;

    // Avoid overlapping runs if one is already active for this website
    const activeRun = await AuditRunModel.findOne({
      websiteId: site._id,
      status: { $in: ["queued", "running"] },
    });
    if (activeRun) continue;

    await enqueueAuditRun({
      website: site,
      user: owner,
      trigger: "scheduled",
    });
  }
}

export async function startAuditWorker(): Promise<Agenda> {
  if (agendaInstance) return agendaInstance;

  const agenda = new Agenda({
    db: { address: env.mongodbUri, collection: "agendaJobs" },
    processEvery: "3 seconds",
    maxConcurrency: 5,
    defaultLockLifetime: 5 * 60 * 1000,
  });

  agenda.define<{ runId: string }>(
    JOB_RUN_AUDIT,
    { concurrency: 3, lockLifetime: 3 * 60 * 1000 },
    async (job: Job<{ runId: string }>) => {
      const runId = job.attrs.data?.runId;
      if (!runId) return;
      try {
        await executeAuditRunById(runId);
      } catch (err) {
        // Defensive catch so no worker exception can ever crash the Node process
        console.error(`[Agenda] Unexpected error in audit run ${runId}:`, err);
      }
    }
  );

  agenda.define(
    JOB_DISPATCH_SCHEDULED,
    { concurrency: 1 },
    async () => {
      try {
        await dispatchDueScheduledAudits();
      } catch (err) {
        console.error("[Agenda] Scheduler dispatch error:", err);
      }
    }
  );

  await agenda.start();
  await agenda.every("1 minute", JOB_DISPATCH_SCHEDULED);

  agendaInstance = agenda;
  console.log("[Agenda] Background audit worker started (MongoDB queue).");
  return agenda;
}

export async function stopAuditWorker(): Promise<void> {
  if (agendaInstance) {
    await agendaInstance.stop();
    agendaInstance = null;
  }
}
