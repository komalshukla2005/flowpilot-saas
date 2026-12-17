import React from "react";
import { CheckCircle2, Clock, Sparkles } from "lucide-react";
import { Logo } from "@/components/Logo";

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-12">
      {/* Left Bright Indigo-Tinted Brand Panel */}
      <div className="relative hidden overflow-hidden border-r border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-10 text-slate-900 lg:col-span-5 lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 -top-20 h-72 w-72 rounded-full bg-indigo-200/45 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -right-20 h-72 w-72 rounded-full bg-violet-200/45 blur-3xl"
        />

        <div className="relative z-10">
          <Logo href="/" variant="light" />
        </div>

        <div className="relative z-10 my-auto max-w-sm py-10">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-white px-3 py-1 text-xs font-semibold text-indigo-700 shadow-2xs">
            <Sparkles className="h-3.5 w-3.5" />
            FlowPilot SaaS
          </span>

          <h2 className="mt-4 text-3xl font-extrabold leading-snug tracking-tight text-slate-900">
            Automated website audits, powered by AI.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Monitor live websites on a schedule, catch SEO and performance
            issues early, and get clear fixes from Gemini AI.
          </p>

          <ul className="mt-7 space-y-3">
            {[
              {
                icon: CheckCircle2,
                color: "text-emerald-600 bg-emerald-50 border-emerald-200",
                text: "Live website crawling & 0–100 health score",
              },
              {
                icon: Clock,
                color: "text-indigo-600 bg-indigo-50 border-indigo-200",
                text: "Scheduled background jobs (Daily to 15 min)",
              },
              {
                icon: Sparkles,
                color: "text-violet-600 bg-violet-50 border-violet-200",
                text: "Prioritized Gemini AI improvement tips",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.text}
                  className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white/90 px-3.5 py-2.5 text-sm font-medium text-slate-700 shadow-2xs"
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${item.color}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>{item.text}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative z-10 text-xs font-medium text-slate-500">
          © 2026 FlowPilot · Automated Website Monitoring
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex flex-col items-center justify-center bg-slate-50/70 px-4 py-12 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-md">
          <div className="mb-7 flex justify-center lg:hidden">
            <Logo href="/" variant="light" />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-md shadow-slate-200/60 sm:p-8">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {title}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
