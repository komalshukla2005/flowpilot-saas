import type { AuditRunStatus, IssueSeverity, PlanId } from "@/types";

export function scoreColorClasses(score?: number | null): {
  text: string;
  stroke: string;
  bg: string;
  ring: string;
} {
  if (score == null) {
    return {
      text: "text-slate-500",
      stroke: "stroke-slate-300",
      bg: "bg-slate-100",
      ring: "ring-slate-200",
    };
  }
  if (score >= 80) {
    return {
      text: "text-emerald-700",
      stroke: "stroke-emerald-500",
      bg: "bg-emerald-50",
      ring: "ring-emerald-200",
    };
  }
  if (score >= 50) {
    return {
      text: "text-amber-700",
      stroke: "stroke-amber-500",
      bg: "bg-amber-50",
      ring: "ring-amber-200",
    };
  }
  return {
    text: "text-rose-700",
    stroke: "stroke-rose-500",
    bg: "bg-rose-50",
    ring: "ring-rose-200",
  };
}

export function ScoreRing({
  score,
  size = 96,
  label = "Score",
}: {
  score?: number | null;
  size?: number;
  label?: string;
}) {
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const safeScore = score == null ? 0 : Math.max(0, Math.min(100, score));
  const offset = circumference - (safeScore / 100) * circumference;
  const colors = scoreColorClasses(score);

  return (
    <div className="relative inline-flex flex-col items-center justify-center">
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-slate-200"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={`transition-all duration-500 ${colors.stroke}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-2xl font-bold leading-none ${colors.text}`}>
          {score == null ? "—" : score}
        </span>
        <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
          {label}
        </span>
      </div>
    </div>
  );
}

export function ScoreBadge({ score }: { score?: number | null }) {
  const c = scoreColorClasses(score);
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${c.bg} ${c.text} ${c.ring}`}
    >
      {score == null ? "Pending" : `${score} / 100`}
    </span>
  );
}

export function PlanBadge({ plan }: { plan: PlanId }) {
  const map: Record<PlanId, string> = {
    free: "bg-slate-100 text-slate-700 ring-slate-200",
    pro: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    business: "bg-violet-50 text-violet-700 ring-violet-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${map[plan]}`}
    >
      {plan}
    </span>
  );
}

export function RunStatusBadge({ status }: { status?: AuditRunStatus | null }) {
  if (!status) {
    return (
      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
        Not run yet
      </span>
    );
  }
  const map: Record<AuditRunStatus, { label: string; cls: string; dot: string }> = {
    queued: {
      label: "Queued",
      cls: "bg-sky-50 text-sky-700 ring-sky-200",
      dot: "bg-sky-500",
    },
    running: {
      label: "Running",
      cls: "bg-indigo-50 text-indigo-700 ring-indigo-200",
      dot: "bg-indigo-500 animate-pulse",
    },
    completed: {
      label: "Completed",
      cls: "bg-emerald-50 text-emerald-700 ring-emerald-200",
      dot: "bg-emerald-500",
    },
    failed: {
      label: "Failed",
      cls: "bg-rose-50 text-rose-700 ring-rose-200",
      dot: "bg-rose-500",
    },
  };
  const item = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${item.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />
      {item.label}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: IssueSeverity }) {
  const map: Record<IssueSeverity, string> = {
    high: "bg-rose-50 text-rose-700 ring-rose-200",
    medium: "bg-amber-50 text-amber-700 ring-amber-200",
    low: "bg-slate-100 text-slate-700 ring-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${map[severity]}`}
    >
      {severity}
    </span>
  );
}
