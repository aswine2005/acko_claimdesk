import { ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

export function Brand({ light = false, to = "/queue" }) {
  const content = (
    <span className="inline-flex items-center gap-2.5">
      <span
        className={
          light
            ? "flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white ring-1 ring-inset ring-white/20"
            : "flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white"
        }
      >
        <ShieldCheck className="h-5 w-5" strokeWidth={2.2} />
      </span>
      <span className="leading-tight">
        <span
          className={
            light
              ? "block text-[14px] font-bold tracking-tight text-white"
              : "block text-[14px] font-bold tracking-tight text-slate-900"
          }
        >
          ClaimDesk
        </span>
        <span
          className={
            light
              ? "block text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400"
              : "block text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500"
          }
        >
          Ops console
        </span>
      </span>
    </span>
  );

  if (!to) return content;
  return (
    <Link to={to} className="rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
      {content}
    </Link>
  );
}
