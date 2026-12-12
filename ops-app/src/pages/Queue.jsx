import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Flag,
  Inbox,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  TimerReset,
} from "lucide-react";
import {
  CLAIM_TYPES,
  CLAIM_TYPE_SHORT,
  FLAG_LABELS,
  SORT_OPTIONS,
  STATUS_FILTER_ORDER,
  formatDate,
  formatDateTime,
  inr,
  statusMeta,
} from "@claimdesk/shared";
import { AppShell } from "../components/AppShell.jsx";
import { Alert } from "../components/Alert.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const PAGE_SIZE = 25;

const EMPTY_FILTERS = {
  q: "",
  statuses: [],
  claimType: "",
  network: "",
  dateFrom: "",
  dateTo: "",
  sort: "newest",
};

function hasFilters(filters) {
  return Boolean(
    filters.q ||
      filters.statuses.length ||
      filters.claimType ||
      filters.network ||
      filters.dateFrom ||
      filters.dateTo
  );
}

function StatCard({ icon: Icon, label, value, tone }) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
        <p className="mt-0.5 text-xl font-bold tracking-tight text-slate-900">{value}</p>
      </div>
    </div>
  );
}

function SkeletonRow() {
  return (
    <tr className="border-b border-slate-100 last:border-0">
      {[0, 1, 2, 3, 4, 5, 6].map((cell) => (
        <td key={cell} className="px-3 py-3.5">
          <div className="h-3.5 animate-pulse rounded bg-slate-100" />
        </td>
      ))}
    </tr>
  );
}

function hoursSince(istString) {
  if (!istString) return null;
  const at = Date.parse(`${istString}+05:30`);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.round((Date.now() - at) / 3_600_000));
}

export function Queue() {
  const { token } = useAuth();
  const navigate = useNavigate();

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [resetting, setResetting] = useState(false);
  const [runningSla, setRunningSla] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) =>
        current.q === searchInput ? current : { ...current, q: searchInput }
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const filterKey = useMemo(() => JSON.stringify(filters), [filters]);
  useEffect(() => {
    setPage(1);
  }, [filterKey]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (filters.statuses.length) params.set("status", filters.statuses.join(","));
    if (filters.claimType) params.set("claim_type", filters.claimType);
    if (filters.network) params.set("network", filters.network);
    if (filters.dateFrom) params.set("date_from", filters.dateFrom);
    if (filters.dateTo) params.set("date_to", filters.dateTo);
    params.set("sort", filters.sort);
    params.set("page", String(page));
    params.set("page_size", String(PAGE_SIZE));
    return params.toString();
  }, [filters, page]);

  useEffect(() => {
    const controller = new AbortController();
    setRefreshing(true);
    api(`/api/ops/claims?${queryString}`, { token, signal: controller.signal })
      .then((result) => {
        setData(result);
        setError("");
      })
      .catch((err) => {
        if (err.name !== "AbortError") setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => controller.abort();
  }, [queryString, token, reloadKey]);

  const loadStats = useCallback(async () => {
    try {
      const result = await api("/api/ops/stats", { token });
      setStats(result);
    } catch {
      // Stats are a summary only; the queue itself reports errors.
    }
  }, [token]);

  useEffect(() => {
    loadStats();
  }, [loadStats, reloadKey]);

  const claims = data?.claims || [];
  const counts = data?.counts || {};
  const total = data?.total ?? 0;
  const totalAll = data?.total_all ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const active = hasFilters(filters);

  async function handleReset() {
    const confirmed = window.confirm(
      "Reset the demo database to the seeded claims? This deletes every claim filed through the app and restores the original seed data."
    );
    if (!confirmed) return;
    setResetting(true);
    setNotice("");
    try {
      const result = await api("/api/admin/reset", { method: "POST" });
      setNotice(
        `Demo data reset: ${result.claims} claims, ${result.policies} policies and ${result.garages} garages restored.`
      );
      setFilters(EMPTY_FILTERS);
      setSearchInput("");
      setPage(1);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setResetting(false);
    }
  }

  async function handleRunSla() {
    setRunningSla(true);
    setNotice("");
    try {
      const result = await api("/api/admin/run-sla", { method: "POST", body: {} });
      const actions = result.actions || [];
      const reminders = actions.filter((a) => a.action === "REMINDER_SENT").length;
      const closed = actions.filter((a) => a.action === "AUTO_CLOSED").length;
      const breaches = actions.filter((a) => a.action === "SLA_BREACH").length;
      setNotice(
        actions.length
          ? `SLA job ran: ${reminders} reminder${reminders === 1 ? "" : "s"}, ${closed} auto-closed, ${breaches} breach alert${breaches === 1 ? "" : "s"}.`
          : "SLA job ran: nothing was due just now."
      );
      setReloadKey((key) => key + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setRunningSla(false);
    }
  }

  return (
    <AppShell>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">
            Claims queue
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Everything waiting on the team
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">
            Search, filter and open any claim. Updates you make here appear on the
            customer&apos;s tracking page.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunSla}
          disabled={runningSla}
          className="btn-secondary shrink-0"
          title="Run the SLA reminder, auto-close and breach job now"
        >
          {runningSla ? <Spinner /> : <TimerReset className="h-4 w-4" />}
          Run SLA job
        </button>
        <button
          type="button"
          onClick={handleReset}
          disabled={resetting}
          className="btn-secondary shrink-0"
          title="Restore the seeded demo claims"
        >
          {resetting ? <Spinner /> : <RotateCcw className="h-4 w-4" />}
          Reset demo data
        </button>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          icon={ClipboardList}
          label="Total claims"
          value={stats ? stats.total : totalAll}
          tone="bg-brand-50 text-brand-700"
        />
        <StatCard
          icon={TimerReset}
          label="Docs pending"
          value={stats ? stats.docs_pending : counts.DOCS_PENDING ?? 0}
          tone="bg-amber-50 text-amber-700"
        />
        <StatCard
          icon={Search}
          label="In review"
          value={stats ? stats.in_review : (counts.MANUAL_REVIEW ?? 0) + (counts.SENIOR_REVIEW ?? 0)}
          tone="bg-indigo-50 text-indigo-700"
        />
        <StatCard
          icon={AlertTriangle}
          label="Flagged"
          value={stats ? stats.flagged : "—"}
          tone="bg-rose-50 text-rose-700"
        />
        <StatCard
          icon={TimerReset}
          label="SLA breaches"
          value={stats ? stats.sla_breaches : "—"}
          tone="bg-orange-50 text-orange-700"
        />
      </div>

      {notice && (
        <Alert variant="success" className="mt-5">
          {notice}
        </Alert>
      )}
      {error && (
        <Alert variant="error" className="mt-5" title="The queue couldn't be loaded">
          {error}
        </Alert>
      )}

      <section className="card mt-5">
        <div className="border-b border-slate-100 p-4">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-9"
                placeholder="Search claim ID, policy, registration, customer or garage"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:w-auto">
              <select
                className="input"
                value={filters.claimType}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, claimType: event.target.value }))
                }
                aria-label="Filter by claim type"
              >
                <option value="">All types</option>
                {CLAIM_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {CLAIM_TYPE_SHORT[type]}
                  </option>
                ))}
              </select>
              <select
                className="input"
                value={filters.network}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, network: event.target.value }))
                }
                aria-label="Filter by garage network"
              >
                <option value="">Any garage</option>
                <option value="true">In-network</option>
                <option value="false">Outside network</option>
              </select>
              <select
                className="input"
                value={filters.sort}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, sort: event.target.value }))
                }
                aria-label="Sort claims"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setFilters(EMPTY_FILTERS);
                  setSearchInput("");
                }}
                disabled={!active}
                className="btn-secondary"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                setFilters((current) => ({ ...current, statuses: [] }))
              }
              className={`chip transition ${
                filters.statuses.length === 0
                  ? "bg-slate-900 text-white ring-slate-900"
                  : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              All
              <span className="opacity-70">{totalAll}</span>
            </button>
            {STATUS_FILTER_ORDER.map((status) => {
              const selected = filters.statuses.includes(status);
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() =>
                    setFilters((current) => ({
                      ...current,
                      statuses: selected
                        ? current.statuses.filter((s) => s !== status)
                        : [...current.statuses, status],
                    }))
                  }
                  className={`chip transition ${
                    selected
                      ? "bg-slate-900 text-white ring-slate-900"
                      : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"
                  }`}
                  title={statusMeta(status).label}
                >
                  {statusMeta(status).label}
                  <span className="opacity-70">{counts[status] ?? 0}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-500">
              <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
              Incident from
              <input
                type="date"
                className="input !w-auto !py-1.5 text-xs"
                value={filters.dateFrom}
                max={filters.dateTo || undefined}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, dateFrom: event.target.value }))
                }
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-500">
              to
              <input
                type="date"
                className="input !w-auto !py-1.5 text-xs"
                value={filters.dateTo}
                min={filters.dateFrom || undefined}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, dateTo: event.target.value }))
                }
              />
            </label>
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-slate-400">
              {refreshing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Updating
                </>
              ) : (
                <>
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {total} matching claim{total === 1 ? "" : "s"}
                </>
              )}
            </span>
          </div>
        </div>

        {loading ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <tbody>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
                  <SkeletonRow key={row} />
                ))}
              </tbody>
            </table>
          </div>
        ) : claims.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Inbox}
              title={active ? "No claims match these filters" : "The queue is empty"}
              body={
                active
                  ? "Try a broader search or clear the status filters."
                  : "New claims filed by customers will appear here automatically."
              }
              action={
                active ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setFilters(EMPTY_FILTERS);
                      setSearchInput("");
                    }}
                  >
                    Clear filters
                  </button>
                ) : null
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80">
                  <th className="table-th pl-4">Claim</th>
                  <th className="table-th">Customer &amp; vehicle</th>
                  <th className="table-th">Type</th>
                  <th className="table-th">Garage</th>
                  <th className="table-th text-right">Estimate</th>
                  <th className="table-th">Flags</th>
                  <th className="table-th">Status</th>
                  <th className="table-th pr-4">Updated</th>
                </tr>
              </thead>
              <tbody>
                {claims.map((claim) => {
                  const garage = claim.garage;
                  const flags = claim.flags || [];
                  return (
                    <tr
                      key={claim.claim_id}
                      onClick={() => navigate(`/claims/${claim.claim_id}`)}
                      className="cursor-pointer border-b border-slate-100 transition last:border-0 hover:bg-brand-50/40"
                    >
                      <td className="table-td pl-4">
                        <Link
                          to={`/claims/${claim.claim_id}`}
                          onClick={(event) => event.stopPropagation()}
                          className="font-semibold text-slate-900 hover:text-brand-700"
                        >
                          {claim.claim_id}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Reported {formatDateTime(claim.reported_at)}
                        </p>
                      </td>
                      <td className="table-td">
                        <p className="font-medium text-slate-800">{claim.customer?.full_name}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {claim.policy?.vehicle_registration} · {claim.policy?.policy_number}
                        </p>
                      </td>
                      <td className="table-td">
                        <span className="chip bg-slate-50 text-slate-600 ring-slate-200">
                          {CLAIM_TYPE_SHORT[claim.claim_type] || claim.claim_type}
                        </span>
                      </td>
                      <td className="table-td">
                        {garage ? (
                          <>
                            <p className="max-w-[13rem] truncate text-slate-700">{garage.name}</p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {garage.network ? "In-network" : "Outside network"}
                            </p>
                          </>
                        ) : (
                          <span className="text-slate-400">Not selected</span>
                        )}
                      </td>
                      <td className="table-td text-right">
                        <span className="font-semibold text-slate-900">
                          {claim.gross_estimate_inr > 0 ? inr(claim.gross_estimate_inr) : "—"}
                        </span>
                      </td>
                      <td className="table-td">
                        {flags.length ? (
                          <span
                            className="chip bg-rose-50 text-rose-700 ring-rose-200"
                            title={flags.map((flag) => FLAG_LABELS[flag] || flag).join(", ")}
                          >
                            <Flag className="h-3 w-3" />
                            {flags.length}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="table-td">
                        <StatusBadge status={claim.status} size="sm" />
                      </td>
                      <td className="table-td pr-4">
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          {formatDate(claim.status_updated_at)}
                          <ArrowRight className="h-3 w-3 text-slate-300" />
                        </span>
                        {claim.sla_breached_at ? (
                          <p className="mt-1">
                            <span className="chip bg-rose-50 text-rose-700 ring-rose-200">
                              SLA breached
                            </span>
                          </p>
                        ) : (
                          hoursSince(claim.status_updated_at) !== null &&
                          ["DOCS_PENDING", "MANUAL_REVIEW", "SENIOR_REVIEW"].includes(
                            claim.status
                          ) && (
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              Waiting {hoursSince(claim.status_updated_at)}h
                            </p>
                          )
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            {total === 0
              ? "No claims"
              : `Showing ${(page - 1) * PAGE_SIZE + 1}-${Math.min(
                  page * PAGE_SIZE,
                  total
                )} of ${total}`}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-secondary !px-2.5 !py-1.5"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold text-slate-600">
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              className="btn-secondary !px-2.5 !py-1.5"
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              disabled={page >= pageCount || loading}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>
    </AppShell>
  );
}
