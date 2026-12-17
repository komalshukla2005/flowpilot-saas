import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  Globe,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { ScrollButton } from "@/components/ScrollButton";
import { PLAN_LIST } from "@/lib/plans";

export default function LandingPage() {
  const steps = [
    {
      num: "01",
      icon: Globe,
      title: "Add a Live Website",
      desc: "FlowPilot validates format, resolves DNS, and checks live reachability before scheduling.",
    },
    {
      num: "02",
      icon: Clock,
      title: "Background Crawls",
      desc: "Idempotent jobs crawl homepage + up to 5 internal pages on schedule, respecting robots.txt.",
    },
    {
      num: "03",
      icon: ShieldCheck,
      title: "Structured Scoring",
      desc: "Checks HTTPS, latency, page size, meta tags, H1s, image alts, sitemap.xml, and schema.org.",
    },
    {
      num: "04",
      icon: Sparkles,
      title: "Gemini AI Action Plan",
      desc: "AI analyzes your saved audit JSON and returns prioritized SEO, speed, a11y, and content fixes.",
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between px-4 py-3.5 sm:px-6 lg:px-10">
          <Logo href="/" />
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <ScrollButton
              targetId="workflow"
              className="cursor-pointer transition hover:text-indigo-600"
            >
              How it works
            </ScrollButton>
            <ScrollButton
              targetId="pricing"
              className="cursor-pointer transition hover:text-indigo-600"
            >
              Pricing
            </ScrollButton>
          </nav>
          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700"
            >
              Start Free
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-80 max-w-4xl rounded-full bg-gradient-to-r from-indigo-500/15 via-violet-500/15 to-sky-500/15 blur-3xl"
        />
        <div className="relative mx-auto w-full max-w-[1440px] px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20 lg:px-10">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-700">
              <Zap className="h-3.5 w-3.5" />
              Scheduled Website Audits + Gemini AI Insights
            </span>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              Know exactly what to fix on your website —{" "}
              <span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">
                automatically.
              </span>
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate-600 sm:text-lg">
              FlowPilot runs scheduled background crawls across your real live
              websites, scores SEO, speed, accessibility, and technical health,
              and turns every audit report into prioritized AI recommendations.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/signup"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700 sm:w-auto"
              >
                Create Free Account
                <ArrowRight className="h-4 w-4" />
              </Link>
              <ScrollButton
                targetId="pricing"
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 sm:w-auto"
              >
                View Plans
              </ScrollButton>
            </div>
          </div>

          <div className="mx-auto mt-14 max-w-6xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-200/80">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </div>
              <span className="rounded-md border border-slate-200 bg-white px-3 py-0.5 font-mono text-[11px] text-slate-600">
                flowpilot.app/dashboard/websites/live-audit
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Worker Active
              </span>
            </div>

            <div className="grid gap-4 bg-slate-50/40 p-5 sm:grid-cols-12 sm:p-6">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:col-span-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Latest Audit Score
                </p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-4xl font-extrabold text-slate-900">
                    92
                  </span>
                  <span className="text-sm font-semibold text-emerald-600">
                    / 100 · Healthy
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {["HTTPS", "robots.txt", "sitemap.xml", "schema.org"].map(
                    (check) => (
                      <span
                        key={check}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {check}
                      </span>
                    )
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/80 via-white to-white p-4 shadow-2xs sm:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                    Gemini AI Recommendations
                  </span>
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                    Pro / Business
                  </span>
                </div>
                <ul className="mt-3 space-y-2 text-xs text-slate-700">
                  <li className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                    <span>
                      <strong className="text-slate-900">Speed:</strong> Defer 2
                      render-blocking scripts on <code>/pricing</code> to cut
                      TTFB and LCP.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                    <span>
                      <strong className="text-slate-900">SEO:</strong> Add
                      unique 145-char meta descriptions on 2 crawled internal
                      pages.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span>
                      <strong className="text-slate-900">Accessibility:</strong>{" "}
                      Supply descriptive <code>alt</code> attributes for 4
                      footer logos.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div id="workflow" className="mt-16 scroll-mt-24">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                How FlowPilot Works
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                From live URL to AI fix list in four steps
              </h2>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s) => {
                const Icon = s.icon;
                return (
                  <div
                    key={s.title}
                    className="group rounded-2xl border border-slate-200 bg-slate-50/70 p-5 transition hover:-translate-y-0.5 hover:border-indigo-200 hover:bg-white hover:shadow-md"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="font-mono text-xs font-bold text-slate-400">
                        {s.num}
                      </span>
                    </div>
                    <h3 className="mt-4 text-sm font-bold text-slate-900">
                      {s.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {s.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section
        id="pricing"
        className="mx-auto w-full max-w-[1440px] scroll-mt-20 px-4 py-16 sm:px-6 sm:py-20 lg:px-10"
      >
        <div className="mx-auto max-w-2xl text-center">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
            <Cpu className="h-4 w-4" />
            Simple Subscription Plans
          </div>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Start free, scale when your sites grow
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Powered by Razorpay Test Mode checkout with verified webhook state
            sync and server-side plan enforcement.
          </p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {PLAN_LIST.map((plan) => (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border bg-white p-6 transition ${
                plan.highlighted
                  ? "border-indigo-500 shadow-lg shadow-indigo-500/10 ring-2 ring-indigo-500/20"
                  : "border-slate-200 shadow-xs hover:border-slate-300"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900">
                    {plan.name}
                  </h3>
                  {plan.highlighted ? (
                    <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      Most Popular
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 text-xs text-slate-500">{plan.tagline}</p>
                <div className="mt-5 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-900">
                    {plan.priceLabel}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    / month
                  </span>
                </div>

                <ul className="mt-6 space-y-2.5">
                  {plan.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2.5 text-xs text-slate-700"
                    >
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                href="/signup"
                className={`mt-7 inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  plan.highlighted
                    ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700"
                    : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                Get Started with {plan.name}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <footer className="mt-auto border-t border-slate-200 bg-white text-slate-600">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-14 sm:px-6 lg:px-10">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
            {/* Brand column */}
            <div className="lg:col-span-5">
              <Logo href="/" variant="light" />
              <p className="mt-4 max-w-sm text-xs leading-relaxed text-slate-600">
                FlowPilot is a full-stack subscription SaaS for automated live
                website auditing, structured health scoring, and Gemini AI
                optimization insights.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Background audit workers ready
              </div>
            </div>

            {/* Product column */}
            <div className="lg:col-span-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Product
              </h3>
              <ul className="mt-4 space-y-2.5 text-xs text-slate-600">
                <li>
                  <ScrollButton
                    targetId="workflow"
                    className="cursor-pointer transition hover:text-indigo-600"
                  >
                    How it Works
                  </ScrollButton>
                </li>
                <li>
                  <ScrollButton
                    targetId="pricing"
                    className="cursor-pointer transition hover:text-indigo-600"
                  >
                    Pricing Plans
                  </ScrollButton>
                </li>
                <li>
                  <Link
                    href="/dashboard"
                    className="transition hover:text-indigo-600"
                  >
                    Websites
                  </Link>
                </li>
                <li>
                  <Link
                    href="/dashboard/billing"
                    className="transition hover:text-indigo-600"
                  >
                    Billing &amp; Plans
                  </Link>
                </li>
              </ul>
            </div>

            {/* Account column */}
            <div className="lg:col-span-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Account
              </h3>
              <ul className="mt-4 space-y-2.5 text-xs text-slate-600">
                <li>
                  <Link href="/login" className="transition hover:text-indigo-600">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/signup" className="transition hover:text-indigo-600">
                    Create Free Account
                  </Link>
                </li>
                <li>
                  <Link
                    href="/forgot-password"
                    className="transition hover:text-indigo-600"
                  >
                    Reset Password
                  </Link>
                </li>
              </ul>
            </div>

            {/* Capabilities column */}
            <div className="lg:col-span-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                Core Capabilities
              </h3>
              <ul className="mt-4 space-y-2 text-xs text-slate-600">
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-indigo-600" />
                  Live Multi-Page Website Crawling
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-indigo-600" />
                  Automated Scheduled Monitoring
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-indigo-600" />
                  0–100 Technical Health Scoring
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-indigo-600" />
                  AI-Powered Optimization Insights
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-center justify-between gap-2 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row">
            <p>© 2026 FlowPilot. All rights reserved.</p>
            <p>Automated Website Audits &amp; AI Performance Monitoring</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
