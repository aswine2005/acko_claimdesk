import { ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

export function Brand({ compact = false, light = false, to = "/claims" }) {
  const content = (
    <span className="inline-flex items-center gap-2.5">
      <span
        className={
          light
            ? "flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-inset ring-white/25"
            : "flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white shadow-sm"
        }
      >
        <ShieldCheck className="h-5 w-5" strokeWidth={2.2} />
      </span>
      <span className="leading-tight">
        <span
          className={
            light
              ? "block text-[15px] font-bold tracking-tight text-white"
              : "block text-[15px] font-bold tracking-tight text-slate-900"
          }
        >
          ClaimDesk
        </span>
        {!compact && (
          <span
            className={
              light
                ? "block text-[10px] font-medium uppercase tracking-[0.16em] text-white/70"
                : "block text-[10px] font-medium uppercase tracking-[0.16em] text-slate-500"
            }
          >
            Motor claims
          </span>
        )}
      </span>
    </span>
  );

  if (!to) return content;
  return (
    <Link to={to} className="rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
      {content}
    </Link>
  );
}
