import { statusMeta } from "@claimdesk/shared";

export function StatusBadge({ status, size = "md" }) {
  const meta = statusMeta(status);
  return (
    <span
      className={`chip ${meta.badge} ${size === "sm" ? "px-2 py-0.5 text-[10px]" : ""}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}
