import { statusMeta } from "@claimdesk/shared";

export function StatusBadge({ status, customer = false, size = "md" }) {
  const meta = statusMeta(status);
  return (
    <span
      className={`chip ${meta.badge} ${
        size === "sm" ? "px-2 py-0.5 text-[11px]" : ""
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {customer ? meta.customerLabel : meta.label}
    </span>
  );
}
