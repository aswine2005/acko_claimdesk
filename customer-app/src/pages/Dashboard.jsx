import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  CarFront,
  FilePlus2,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  CLAIM_TYPE_LABELS,
  formatDate,
  formatDateTime,
  inr,
  firstName,
  todayInputValue,
} from "@claimdesk/shared";
import { AppShell } from "../components/AppShell.jsx";
import { Alert } from "../components/Alert.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const NOTIFICATION_COPY = {
  ACK: "Claim received",
  DOCS_MISSING: "Documents needed",
  APPROVED: "Claim approved",
  NCB_ADVISORY: "Your decision needed",
  REMINDER: "Friendly reminder",
  AUTO_CLOSED: "Claim auto-closed",
  SLA_BREACH: "SLA breach",
  AGENT_MESSAGE: "Message from the claims team",
};

function SkeletonCard() {
  return (
    <div className="card animate-pulse p-5">
      <div className="flex items-center justify-between">
        <div className="h-4 w-24 rounded bg-slate-200" />
        <div className="h-6 w-24 rounded-full bg-slate-100" />
      </div>
      <div className="mt-4 h-3 w-40 rounded bg-slate-100" />
      <div className="mt-2 h-3 w-56 rounded bg-slate-100" />
      <div className="mt-6 h-10 w-full rounded-xl bg-slate-100" />
    </div>
  );
}

function VehicleCard({ vehicle }) {
  const policy = vehicle.policy;
  const today = todayInputValue();
  const active = policy ? today >= policy.start_date && today <= policy.end_date : false;
  return (
    <article className="card overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <CarFront className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-base font-bold tracking-tight text-slate-900">
              {vehicle.make} {vehicle.model}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {vehicle.registration_number}
              {vehicle.variant ? ` · ${vehicle.variant}` : ""}
              {vehicle.year ? ` · ${vehicle.year}` : ""}
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ${
            active
              ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
              : "bg-amber-50 text-amber-800 ring-amber-200"
          }`}
        >
          {active ? "Active" : "Check dates"}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-4 p-5 text-sm">
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Policy
          </dt>
          <dd className="mt-0.5 font-semibold text-slate-900">
            {policy?.policy_number || "Not added"}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Product
          </dt>
          <dd className="mt-0.5 truncate font-semibold text-slate-900">
            {policy?.plan?.name || "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            IDV
          </dt>
          <dd className="mt-0.5 font-semibold text-slate-900">{inr(policy?.idv_inr)}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Cover ends
          </dt>
          <dd className="mt-0.5 font-semibold text-slate-900">{formatDate(policy?.end_date)}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-2 px-5 pb-5">
        {policy?.zero_dep_addon && (
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-brand-800 ring-1 ring-brand-100">
            <Sparkles className="h-3 w-3" /> Zero-dep
          </span>
        )}
        <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
          NCB {policy?.ncb_percent ?? 0}%
        </span>
        {policy?.plan?.coverage_type === "third_party" && (
          <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-800 ring-1 ring-amber-200">
            Third party only
          </span>
        )}
      </div>
    </article>
  );
}

export function Dashboard() {
  const { token, user, vehicles, updateVehicles } = useAuth();
  const location = useLocation();
  const [claims, setClaims] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const [profile, claimsData, notifData] = await Promise.all([
          api("/api/customer/profile", { token }),
          api("/api/customer/claims", { token }),
          api("/api/customer/notifications", { token }),
        ]);
        updateVehicles(profile.vehicles || []);
        setClaims(claimsData.claims || []);
        setNotifications(notifData.notifications || []);
        setError("");
      } catch (err) {
        if (!silent) setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [token, updateVehicles]
  );

  useEffect(() => {
    load();
    const interval = setInterval(() => load({ silent: true }), 30000);
    const onVisible = () => {
      if (document.visibilityState === "visible") load({ silent: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const openClaims = useMemo(
    () => claims.filter((claim) => !["SETTLED", "REJECTED", "AUTO_CLOSED", "WITHDRAWN"].includes(claim.status)),
    [claims]
  );
  const needsAction = useMemo(
    () => claims.filter((claim) => ["DOCS_PENDING", "CUSTOMER_CONFIRMATION_PENDING"].includes(claim.status)),
    [claims]
  );

  return (
    <AppShell>
      {location.state?.vehicleAdded && (
        <Alert variant="success" className="mb-5" title="Vehicle added">
          Your car and policy are registered. You can file a claim against it now.
        </Alert>
      )}

      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500">Namaste, {firstName(user?.full_name)}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Every car and claim, in one place.
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">
            Register a vehicle, file a claim and follow the payout estimate from first
            click to settlement.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link to="/vehicles/new" className="btn-secondary">
            <Plus className="h-4 w-4" />
            Add vehicle
          </Link>
          <Link
            to={vehicles.length ? "/claims/new" : "/vehicles/new"}
            className="btn-primary"
          >
            <FilePlus2 className="h-4 w-4" />
            {vehicles.length ? "File a claim" : "Register a vehicle"}
          </Link>
        </div>
      </div>

      {error && (
        <Alert variant="error" className="mt-6" title="We couldn't load your account">
          {error}
        </Alert>
      )}

      {loading ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : vehicles.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={CarFront}
            title="Add your first car to get started"
            body="ClaimDesk needs a vehicle and an active policy before a claim can be filed. It takes about two minutes."
            action={
              <Link to="/vehicles/new" className="btn-primary">
                <Plus className="h-4 w-4" /> Add vehicle and policy
              </Link>
            }
          />
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {vehicles.map((vehicle) => (
              <VehicleCard key={vehicle.vehicle_id} vehicle={vehicle} />
            ))}
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <section>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-slate-900">Your claims</h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {claims.length
                      ? `${openClaims.length} open · ${claims.length} total`
                      : "No claims filed yet"}
                  </p>
                </div>
                {needsAction.length > 0 && (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
                    {needsAction.length} need you
                  </span>
                )}
              </div>

              {claims.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    icon={ShieldCheck}
                    title="No claims yet - and that's a good thing"
                    body="When something happens, file a claim here. You'll see the estimated payout and what's needed next."
                    action={
                      <Link to="/claims/new" className="btn-primary">
                        <FilePlus2 className="h-4 w-4" /> File your first claim
                      </Link>
                    }
                  />
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {claims.map((claim) => (
                    <Link
                      key={claim.claim_id}
                      to={`/claims/${claim.claim_id}`}
                      className="card group block p-4 transition hover:border-brand-200 hover:shadow-md"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">{claim.claim_id}</span>
                            <StatusBadge status={claim.status} customer />
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {CLAIM_TYPE_LABELS[claim.claim_type]} ·{" "}
                            {claim.policy?.vehicle?.registration_number} ·{" "}
                            {formatDate(claim.incident_date)}
                          </p>
                        </div>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:text-brand-700" />
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <CalendarDays className="h-3.5 w-3.5" />
                          Updated {formatDateTime(claim.status_updated_at)}
                        </span>
                        {claim.status === "DOCS_PENDING" && claim.missing_documents?.length > 0 && (
                          <span className="font-semibold text-amber-700">
                            {claim.missing_documents.length} document
                            {claim.missing_documents.length === 1 ? "" : "s"} pending
                          </span>
                        )}
                        {claim.estimated_payable_inr > 0 && (
                          <span className="font-semibold text-emerald-700">
                            Payout estimate {inr(claim.estimated_payable_inr)}
                          </span>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <aside className="space-y-4">
              <div className="card p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Updates</h2>
                  <Bell className="h-4 w-4 text-slate-400" />
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  We write every customer message to your notification outbox.
                </p>
                {notifications.length === 0 ? (
                  <p className="mt-4 rounded-xl bg-slate-50 px-3 py-4 text-xs leading-relaxed text-slate-500">
                    Nothing yet. When a claim moves, you'll see the update here.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {notifications.slice(0, 6).map((item) => (
                      <li key={item.notification_id} className="flex gap-2.5">
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">
                            {NOTIFICATION_COPY[item.template] || item.template}
                            {item.claim_id ? ` · ${item.claim_id}` : ""}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                            {item.template === "DOCS_MISSING" && item.missing_documents?.length
                              ? `Missing: ${item.missing_documents.join(", ")}`
                              : item.template === "APPROVED"
                                ? `Payout estimate ${inr(item.estimated_payable_inr)}`
                                : item.template === "NCB_ADVISORY"
                                  ? `Payout ${inr(item.estimated_payable_inr)} vs NCB at stake ${inr(item.ncb_stake_inr)}`
                                  : item.template === "REMINDER"
                                    ? "Please upload the documents listed on your claim."
                                    : item.template === "AGENT_MESSAGE" && item.message
                                      ? item.message
                                      : "Open the claim to see the full update."}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {formatDateTime(item.created_at)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white text-brand-700 shadow-sm">
                  <Wrench className="h-4 w-4" />
                </span>
                <h3 className="mt-3 text-sm font-bold text-slate-900">
                  Payout estimate, not a mystery
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Every claim shows depreciation by part, the ₹1,000 deductible and the
                  IDV cap before you decide whether to proceed.
                </p>
                <p className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-800">
                  <MapPin className="h-3 w-3" /> In-network garages unlock cashless repair
                </p>
              </div>
            </aside>
          </div>
        </>
      )}
    </AppShell>
  );
}
