import Link from "next/link";

export function Logo({
  href = "/",
  variant = "light",
  iconOnly = false,
}: {
  href?: string;
  variant?: "light" | "dark";
  iconOnly?: boolean;
}) {
  const isDark = variant === "dark";

  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-2.5"
      title="FlowPilot"
    >
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-blue-600 to-cyan-500 shadow-sm shadow-indigo-600/25 ring-1 ring-inset ring-white/25 transition duration-200 group-hover:scale-[1.03] group-hover:shadow-md">
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-5 w-5"
          aria-hidden="true"
        >
          {/* Stylized geometric 'F' flow ribbons + pilot compass spark */}
          <path
            d="M8 9.5C8 8.12 9.12 7 10.5 7H22.5C23.88 7 25 8.12 25 9.5C25 10.88 23.88 12 22.5 12H13.5V15H19.5C20.88 15 22 16.12 22 17.5C22 18.88 20.88 20 19.5 20H13.5V23.5C13.5 24.88 12.38 26 11 26C9.62 26 8.5 24.88 8.5 23.5V9.5H8Z"
            fill="white"
          />
          <circle cx="23.5" cy="23.5" r="2.75" fill="#A5F3FC" />
        </svg>
      </span>
      {!iconOnly ? (
        <span className="text-[18px] font-extrabold tracking-tight">
          <span className={isDark ? "text-white" : "text-slate-900"}>Flow</span>
          <span
            className={
              isDark
                ? "bg-gradient-to-r from-cyan-300 to-indigo-300 bg-clip-text text-transparent"
                : "bg-gradient-to-r from-indigo-600 to-cyan-600 bg-clip-text text-transparent"
            }
          >
            Pilot
          </span>
        </span>
      ) : null}
    </Link>
  );
}
