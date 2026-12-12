import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";

const STYLES = {
  info: {
    wrap: "border-sky-200 bg-sky-50 text-sky-800",
    Icon: Info,
  },
  success: {
    wrap: "border-emerald-200 bg-emerald-50 text-emerald-800",
    Icon: CheckCircle2,
  },
  warning: {
    wrap: "border-amber-200 bg-amber-50 text-amber-900",
    Icon: TriangleAlert,
  },
  error: {
    wrap: "border-rose-200 bg-rose-50 text-rose-800",
    Icon: AlertCircle,
  },
};

export function Alert({ variant = "info", title, children, className = "" }) {
  const style = STYLES[variant] || STYLES.info;
  const Icon = style.Icon;
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={`flex gap-3 rounded-2xl border px-4 py-3 text-sm ${style.wrap} ${className}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5 leading-relaxed" : "leading-relaxed"}>{children}</div>}
      </div>
    </div>
  );
}
