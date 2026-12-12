import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CarFront,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flag,
  History,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  User,
  Wrench,
  X,
} from "lucide-react";
import {
  CLAIM_STATUSES,
  CLAIM_TYPE_LABELS,
  DOC_TYPE_LABELS,
  DOC_TYPE_SHORT,
  FLAG_DESCRIPTIONS,
  FLAG_LABELS,
  PART_TYPES,
  PART_TYPE_LABELS,
  REQUIRED_DOCUMENTS,
  TERMINAL_STATUSES,
  formatDate,
  formatDateTime,
  inr,
  statusMeta,
} from "@claimdesk/shared";
import { AppShell } from "../components/AppShell.jsx";
import { AgentReview } from "../components/AgentReview.jsx";
import { Alert } from "../components/Alert.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { StatusBadge } from "../components/StatusBadge.jsx";
import { api, downloadFile } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const OPEN_STATUSES = CLAIM_STATUSES.filter((status) => !TERMINAL_STATUSES.includes(status));

const EVENT_STYLES = {
  CLAIM_CREATED: { Icon: FileText, className: "bg-brand-50 text-brand-700" },
  DOCUMENTS_RECEIVED: { Icon: ClipboardCheck, className: "bg-sky-50 text-sky-700" },
  DOCUMENTS_UPLOADED: { Icon: ClipboardCheck, className: "bg-sky-50 text-sky-700" },
  STATUS_CHANGED: { Icon: RefreshCw, className: "bg-violet-50 text-violet-700" },
  NOTE: { Icon: MessageSquare, className: "bg-slate-100 text-slate-600" },
  ESTIMATE_UPDATED: { Icon: Wrench, className: "bg-amber-50 text-amber-700" },
  AGENT_MESSAGE: { Icon: MessageSquare, className: "bg-violet-50 text-violet-700" },
};

function fileSize(bytes) {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function SectionCard({ title, subtitle, action, children, className = "" }) {
  return (
    <section className={`card ${className}`}>
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Timeline({ events }) {
  if (!events.length) {
    return <p className="text-sm text-slate-500">No activity recorded yet.</p>;
  }
  return (
    <ol className="relative space-y-4">
      <span className="absolute bottom-3 left-[15px] top-3 w-px bg-slate-200" aria-hidden="true" />
      {events.map((event) => {
        const style = EVENT_STYLES[event.event_type] || {
          Icon: History,
          className: "bg-slate-100 text-slate-600",
        };
        const Icon = style.Icon;
        return (
          <li key={event.event_id} className="relative flex gap-3">
            <span
              className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${style.className}`}
            >
              <Icon className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 pb-1">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {event.message}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span>{formatDateTime(event.created_at)}</span>
                {event.actor_name && <span>· {event.actor_name}</span>}
                {event.customer_visible ? (
                  <span className="chip bg-emerald-50 text-emerald-700 ring-emerald-200">
                    Visible to customer
                  </span>
                ) : (
                  <span className="chip bg-slate-100 text-slate-500 ring-slate-200">
                    Internal only
                  </span>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Skeleton() {
  return (
    <div className="space-y-4">
      <div className="h-24 animate-pulse rounded-2xl bg-white" />
      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-4">
          <div className="h-48 animate-pulse rounded-2xl bg-white" />
          <div className="h-64 animate-pulse rounded-2xl bg-white" />
        </div>
        <div className="space-y-4">
          <div className="h-56 animate-pulse rounded-2xl bg-white" />
          <div className="h-56 animate-pulse rounded-2xl bg-white" />
        </div>
      </div>
    </div>
  );
}

export function ClaimDetail() {
  const { claimId } = useParams();
  const { token } = useAuth();

  const [claim, setClaim] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);

  const [statusDraft, setStatusDraft] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [statusSuccess, setStatusSuccess] = useState("");

  const [note, setNote] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState("");
  const [noteSuccess, setNoteSuccess] = useState("");

  const [lineDraft, setLineDraft] = useState({ part_type: "metal", description: "", amount_inr: "" });
  const [lineSaving, setLineSaving] = useState(false);
  const [lineError, setLineError] = useState("");
  const [editingLineId, setEditingLineId] = useState(null);
  const [editDraft, setEditDraft] = useState({ part_type: "metal", description: "", amount_inr: "" });

  const [downloadingId, setDownloadingId] = useState(null);
  const [reassessing, setReassessing] = useState(false);
  const [reassessError, setReassessError] = useState("");
  const [reassessSuccess, setReassessSuccess] = useState("");
  const [verifyingId, setVerifyingId] = useState(null);
  const copyTimer = useRef(null);

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const data = await api(`/api/ops/claims/${claimId}`, { token });
        setClaim(data.claim);
        setError("");
      } catch (err) {
        if (!silent) setError(err.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [claimId, token]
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

  useEffect(() => {
    if (claim?.status) setStatusDraft(claim.status);
  }, [claim?.status]);

  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const requiredDocs = claim ? REQUIRED_DOCUMENTS[claim.claim_type] || [] : [];
  const providedDocs = new Set(
    claim
      ? [
          ...(claim.provided_documents || []),
          ...(claim.documents || []).map((document) => document.doc_type),
        ]
      : []
  );
  const missingDocs = requiredDocs.filter((doc) => !providedDocs.has(doc));

  const isClosed = claim ? TERMINAL_STATUSES.includes(claim.status) : false;
  const statusChanged = claim ? statusDraft !== claim.status : false;
  const canSubmitStatus = Boolean(claim) && (statusChanged || statusNote.trim().length > 0);
  const canAddLine =
    lineDraft.description.trim().length > 0 &&
    Number(lineDraft.amount_inr) >= 0 &&
    lineDraft.amount_inr !== "";

  async function copyClaimId() {
    try {
      await navigator.clipboard.writeText(claim.claim_id);
      setCopied(true);
      copyTimer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access can be blocked; the ID is on screen anyway.
    }
  }

  async function handleDownload(document) {
    setDownloadingId(document.document_id);
    try {
      await downloadFile(
        `/api/documents/${document.document_id}/download`,
        token,
        document.file_name
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloadingId(null);
    }
  }

  async function saveStatus(event) {
    event.preventDefault();
    setStatusSaving(true);
    setStatusError("");
    setStatusSuccess("");
    try {
      const data = await api(`/api/ops/claims/${claimId}/status`, {
        method: "PATCH",
        token,
        body: { status: statusDraft, note: statusNote.trim() },
      });
      setClaim(data.claim);
      setStatusNote("");
      setStatusSuccess(
        statusChanged
          ? `Status updated to ${statusMeta(statusDraft).label}. The customer timeline now shows this change.`
          : "Note added with the status update."
      );
    } catch (err) {
      setStatusError(err.message);
    } finally {
      setStatusSaving(false);
    }
  }

  async function saveNote(event) {
    event.preventDefault();
    setNoteSaving(true);
    setNoteError("");
    setNoteSuccess("");
    try {
      await api(`/api/ops/claims/${claimId}/notes`, {
        method: "POST",
        token,
        body: { note: note.trim() },
      });
      setNote("");
      setNoteSuccess("Internal note saved.");
      await load({ silent: true });
    } catch (err) {
      setNoteError(err.message);
    } finally {
      setNoteSaving(false);
    }
  }

  async function addLine(event) {
    event.preventDefault();
    if (!canAddLine) return;
    setLineSaving(true);
    setLineError("");
    try {
      const data = await api(`/api/ops/claims/${claimId}/estimate-lines`, {
        method: "POST",
        token,
        body: {
          part_type: lineDraft.part_type,
          description: lineDraft.description.trim(),
          amount_inr: Number(lineDraft.amount_inr),
        },
      });
      setClaim(data.claim);
      setLineDraft({ part_type: "metal", description: "", amount_inr: "" });
    } catch (err) {
      setLineError(err.message);
    } finally {
      setLineSaving(false);
    }
  }

  function startEdit(line) {
    setEditingLineId(line.line_id);
    setLineError("");
    setEditDraft({
      part_type: line.part_type,
      description: line.description,
      amount_inr: String(line.amount_inr),
    });
  }

  async function saveLine(lineId) {
    setLineSaving(true);
    setLineError("");
    try {
      const data = await api(`/api/ops/claims/${claimId}/estimate-lines/${lineId}`, {
        method: "PATCH",
        token,
        body: {
          part_type: editDraft.part_type,
          description: editDraft.description.trim(),
          amount_inr: Number(editDraft.amount_inr),
        },
      });
      setClaim(data.claim);
      setEditingLineId(null);
    } catch (err) {
      setLineError(err.message);
    } finally {
      setLineSaving(false);
    }
  }

  async function deleteLine(line) {
    const confirmed = window.confirm(
      `Remove "${line.description}" (${inr(line.amount_inr)}) from the estimate?`
    );
    if (!confirmed) return;
    setLineSaving(true);
    setLineError("");
    try {
      const data = await api(`/api/ops/claims/${claimId}/estimate-lines/${line.line_id}`, {
        method: "DELETE",
        token,
      });
      setClaim(data.claim);
      if (editingLineId === line.line_id) setEditingLineId(null);
    } catch (err) {
      setLineError(err.message);
    } finally {
      setLineSaving(false);
    }
  }

  async function reassess() {
    setReassessing(true);
    setReassessError("");
    setReassessSuccess("");
    try {
      const data = await api(`/api/ops/claims/${claimId}/reassess`, {
        method: "POST",
        token,
      });
      setClaim(data.claim);
      setReassessSuccess("The rules engine re-ran and the assessment is up to date.");
    } catch (err) {
      setReassessError(err.message);
    } finally {
      setReassessing(false);
    }
  }

  async function toggleVerify(document) {
    setVerifyingId(document.document_id);
    setError("");
    try {
      const data = await api(
        `/api/ops/claims/${claimId}/documents/${document.document_id}/verify`,
        {
          method: "POST",
          token,
          body: { verified: !document.verified },
        }
      );
      setClaim((current) => ({
        ...current,
        documents: current.documents.map((item) =>
          item.document_id === data.document.document_id ? data.document : item
        ),
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifyingId(null);
    }
  }

  if (loading) {
    return (
      <AppShell>
        <Skeleton />
      </AppShell>
    );
  }

  if (error && !claim) {
    return (
      <AppShell>
        <div className="mx-auto max-w-xl">
          <Alert variant="error" title="We couldn't open this claim">
            {error}
          </Alert>
          <div className="mt-4 flex gap-2">
            <button type="button" className="btn-secondary" onClick={() => load()}>
              Try again
            </button>
            <Link to="/queue" className="btn-primary">
              Back to queue
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!claim) return null;

  const meta = statusMeta(claim.status);
  const garage = claim.garage;
  const vehicle = claim.policy?.vehicle;
  const flags = claim.flags || [];

  return (
    <AppShell>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <Link
            to="/queue"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Claims queue
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{claim.claim_id}</h1>
            <button
              type="button"
              onClick={copyClaimId}
              className="btn-ghost !px-1.5 !py-1"
              title="Copy claim ID"
              aria-label="Copy claim ID"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
            <StatusBadge status={claim.status} />
            {flags.map((flag) => (
              <span key={flag} className="chip bg-rose-50 text-rose-700 ring-rose-200">
                <Flag className="h-3 w-3" />
                {FLAG_LABELS[flag] || flag}
              </span>
            ))}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {CLAIM_TYPE_LABELS[claim.claim_type]} · Incident {formatDate(claim.incident_date)} ·
            Reported {formatDateTime(claim.reported_at)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {refreshing && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Refreshing
            </span>
          )}
          <div className="text-left lg:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Last updated
            </p>
            <p className="text-sm font-semibold text-slate-700">
              {formatDateTime(claim.status_updated_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => load({ silent: true })}
            className="btn-secondary !px-2.5 !py-2"
            title="Refresh claim"
            aria-label="Refresh claim"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && (
        <Alert variant="error" className="mt-4">
          {error}
        </Alert>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-5">
          <AgentReview
            claim={claim}
            token={token}
            onClaimUpdate={(next) => setClaim(next)}
          />
          <SectionCard
            title="Incident"
            subtitle={`${CLAIM_TYPE_LABELS[claim.claim_type]} claim`}
          >
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Incident date
                </dt>
                <dd className="mt-0.5 inline-flex items-center gap-1.5 font-medium text-slate-800">
                  <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                  {formatDate(claim.incident_date)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Reported
                </dt>
                <dd className="mt-0.5 font-medium text-slate-800">
                  {formatDateTime(claim.reported_at)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Customer view
                </dt>
                <dd className="mt-0.5 font-medium text-slate-800">{meta.customerLabel}</dd>
              </div>
            </dl>
            <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                What the customer told us
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {claim.description}
              </p>
            </div>
          </SectionCard>

          <SectionCard
            title="Customer and policy"
            action={
              <span className="chip bg-slate-50 text-slate-600 ring-slate-200">
                {claim.policy?.policy_number}
              </span>
            }
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <User className="h-3.5 w-3.5" /> Policyholder
                </p>
                <p className="mt-1 font-semibold text-slate-900">{claim.customer?.full_name}</p>
                {claim.customer?.phone && (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-500">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    {claim.customer.phone}
                  </p>
                )}
                {claim.customer?.email && (
                  <p className="mt-0.5 break-all text-sm text-slate-500">{claim.customer.email}</p>
                )}
                {claim.customer?.address && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    {claim.customer.address}
                  </p>
                )}
              </div>
              <div>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <CarFront className="h-3.5 w-3.5" /> Vehicle
                </p>
                <p className="mt-1 font-semibold text-slate-900">
                  {vehicle ? `${vehicle.make} ${vehicle.model}` : "—"}
                </p>
                <p className="text-sm text-slate-500">
                  {claim.policy?.vehicle_registration}
                  {vehicle?.variant ? ` · ${vehicle.variant}` : ""}
                  {vehicle?.year ? ` · ${vehicle.year}` : ""}
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      IDV
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-800">
                      {inr(claim.policy?.idv_inr)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      NCB
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-800">
                      {claim.policy?.ncb_percent ?? 0}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Zero-dep
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-800">
                      {claim.policy?.zero_dep_addon ? "Included" : "Not included"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Cover
                    </dt>
                    <dd className="mt-0.5 font-medium text-slate-800">
                      {formatDate(claim.policy?.start_date)} - {formatDate(claim.policy?.end_date)}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Garage"
            action={
              garage ? (
                <span
                  className={`chip ${
                    garage.network
                      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                      : "bg-slate-50 text-slate-600 ring-slate-200"
                  }`}
                >
                  {garage.network ? "In-network / cashless" : "Outside network"}
                </span>
              ) : null
            }
          >
            {garage ? (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-semibold text-slate-900">{garage.name}</p>
                  <p className="mt-1 flex items-start gap-1.5 text-sm leading-relaxed text-slate-500">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    {garage.address}, {garage.city} {garage.pincode}
                  </p>
                  {garage.phone && (
                    <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-500">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      {garage.phone}
                    </p>
                  )}
                </div>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    `${garage.name}, ${garage.address || ""}, ${garage.city} ${garage.pincode || ""}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary shrink-0"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open in Maps
                </a>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                No garage selected. The customer has not chosen where the repair will happen.
              </p>
            )}
          </SectionCard>

          <SectionCard
            title="Repair estimate"
            subtitle="Gross garage estimate, not the final payable amount."
            action={
              <span className="text-base font-bold text-slate-900">
                {inr(claim.gross_estimate_inr)}
              </span>
            }
          >
            {claim.estimate_lines?.length ? (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Part</th>
                      <th className="px-3 py-2 font-semibold">Description</th>
                      <th className="px-3 py-2 text-right font-semibold">Amount</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {claim.estimate_lines.map((line) => {
                      const editing = editingLineId === line.line_id;
                      return (
                        <tr key={line.line_id}>
                          {editing ? (
                            <>
                              <td className="px-2 py-2">
                                <select
                                  className="input !px-2 !py-1.5 text-xs"
                                  value={editDraft.part_type}
                                  onChange={(event) =>
                                    setEditDraft((draft) => ({
                                      ...draft,
                                      part_type: event.target.value,
                                    }))
                                  }
                                >
                                  {PART_TYPES.map((part) => (
                                    <option key={part} value={part}>
                                      {PART_TYPE_LABELS[part]}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2 py-2">
                                <input
                                  className="input !px-2 !py-1.5 text-xs"
                                  value={editDraft.description}
                                  onChange={(event) =>
                                    setEditDraft((draft) => ({
                                      ...draft,
                                      description: event.target.value,
                                    }))
                                  }
                                />
                              </td>
                              <td className="px-2 py-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  className="input !px-2 !py-1.5 text-right text-xs"
                                  value={editDraft.amount_inr}
                                  onChange={(event) =>
                                    setEditDraft((draft) => ({
                                      ...draft,
                                      amount_inr: event.target.value,
                                    }))
                                  }
                                />
                              </td>
                              <td className="px-2 py-2">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    className="btn-primary !px-2 !py-1"
                                    onClick={() => saveLine(line.line_id)}
                                    disabled={lineSaving}
                                    aria-label="Save line"
                                  >
                                    {lineSaving ? (
                                      <Spinner className="h-3.5 w-3.5" />
                                    ) : (
                                      <Save className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-ghost !px-1.5 !py-1"
                                    onClick={() => setEditingLineId(null)}
                                    aria-label="Cancel edit"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="px-3 py-2.5 text-slate-500">
                                {PART_TYPE_LABELS[line.part_type] || line.part_type}
                              </td>
                              <td className="px-3 py-2.5 text-slate-700">{line.description}</td>
                              <td className="px-3 py-2.5 text-right font-medium text-slate-900">
                                {inr(line.amount_inr)}
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    className="btn-ghost !px-1.5 !py-1"
                                    onClick={() => startEdit(line)}
                                    disabled={isClosed}
                                    aria-label="Edit line"
                                    title={isClosed ? "Closed claims can't be edited" : "Edit line"}
                                  >
                                    <Wrench className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-ghost !px-1.5 !py-1 text-rose-500 hover:bg-rose-50"
                                    onClick={() => deleteLine(line)}
                                    disabled={isClosed}
                                    aria-label="Delete line"
                                    title={isClosed ? "Closed claims can't be edited" : "Delete line"}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50/80">
                    <tr>
                      <td
                        colSpan={2}
                        className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                      >
                        Gross estimate
                      </td>
                      <td className="px-3 py-2.5 text-right text-sm font-bold text-slate-900">
                        {inr(claim.gross_estimate_inr)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                No estimate lines yet. Add the garage&apos;s estimate below.
              </p>
            )}

            {lineError && (
              <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-rose-600">
                <AlertTriangle className="h-3.5 w-3.5" /> {lineError}
              </p>
            )}

            {isClosed ? (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
                <Lock className="h-3.5 w-3.5" />
                This claim is closed. Reopen it by changing the status before editing the
                estimate.
              </p>
            ) : (
              <form onSubmit={addLine} className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Add an estimate line
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-[9rem_1fr_8rem_auto]">
                  <select
                    className="input !py-2"
                    value={lineDraft.part_type}
                    onChange={(event) =>
                      setLineDraft((draft) => ({ ...draft, part_type: event.target.value }))
                    }
                    aria-label="Part type"
                  >
                    {PART_TYPES.map((part) => (
                      <option key={part} value={part}>
                        {PART_TYPE_LABELS[part]}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input !py-2"
                    placeholder="What is being repaired?"
                    value={lineDraft.description}
                    onChange={(event) =>
                      setLineDraft((draft) => ({ ...draft, description: event.target.value }))
                    }
                    aria-label="Line description"
                  />
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      ₹
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      className="input !py-2 pl-7"
                      placeholder="0"
                      value={lineDraft.amount_inr}
                      onChange={(event) =>
                        setLineDraft((draft) => ({ ...draft, amount_inr: event.target.value }))
                      }
                      aria-label="Line amount"
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={!canAddLine || lineSaving}
                  >
                    {lineSaving ? <Spinner className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    Add
                  </button>
                </div>
              </form>
            )}
          </SectionCard>

          <SectionCard
            title="Automated assessment"
            subtitle={
              claim.assessment_rule
                ? `Rules engine result · ${claim.assessment_rule}`
                : "Rules engine output"
            }
            action={
              <button
                type="button"
                onClick={reassess}
                disabled={reassessing}
                className="btn-secondary !px-2.5 !py-1.5 text-xs"
                title="Re-run the Phase 2 rules engine"
              >
                {reassessing ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Reassess
              </button>
            }
          >
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Why the claim is in this queue
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {claim.assessment_rule || "—"}
                {claim.assessment?.reason ? ` · ${claim.assessment.reason}` : ""}
              </p>
              {claim.assessment_reason && !claim.assessment?.reason && (
                <p className="mt-1 text-sm text-slate-600">{claim.assessment_reason}</p>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Estimated payout
                </p>
                <p className="mt-0.5 text-base font-bold text-emerald-700">
                  {inr(claim.estimated_payable_inr)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  NCB at stake
                </p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {inr(claim.ncb_stake_inr)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Vehicle age
                </p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {claim.car_age_months ?? 0} mo
                </p>
              </div>
            </div>

            {claim.payout_breakdown?.lines?.length ? (
              <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Part</th>
                      <th className="px-3 py-2 text-right font-semibold">Estimate</th>
                      <th className="px-3 py-2 text-right font-semibold">Dep.</th>
                      <th className="px-3 py-2 text-right font-semibold">Adjusted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {claim.payout_breakdown.lines.map((line) => (
                      <tr key={line.line_no}>
                        <td className="px-3 py-2.5">
                          <span className="block font-medium text-slate-800">
                            {PART_TYPE_LABELS[line.part_type] || line.part_type}
                          </span>
                          <span className="block text-[11px] text-slate-400">{line.description}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-600">
                          {inr(line.amount_inr)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-500">
                          {line.depreciation_percent}%
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium text-slate-900">
                          {inr(line.depreciated_inr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50/80">
                    <tr>
                      <td colSpan={3} className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        After depreciation · less ₹{(claim.payout_breakdown.deductible_inr ?? 1000).toLocaleString("en-IN")} deductible · capped at IDV
                      </td>
                      <td className="px-3 py-2 text-right text-sm font-bold text-slate-900">
                        {inr(claim.estimated_payable_inr)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : claim.payout_breakdown?.is_theft ? (
              <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Theft claim: payout is IDV {inr(claim.policy?.idv_inr)} less the deductible.
              </p>
            ) : null}

            {claim.assessment?.policy_start_date && (
              <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                Policy {formatDate(claim.assessment.policy_start_date)} to{" "}
                {formatDate(claim.assessment.policy_end_date)} · approved claims before this one:{" "}
                {claim.assessment.approved_claims_before ?? 0}
                {claim.zero_dep_applied ? " · zero-depreciation applied" : ""}
              </p>
            )}

            {reassessError && <Alert variant="error" className="mt-3">{reassessError}</Alert>}
            {reassessSuccess && <Alert variant="success" className="mt-3">{reassessSuccess}</Alert>}
          </SectionCard>

          <SectionCard
            title="Documents"
            subtitle={`${claim.documents?.length || 0} on record`}
            action={
              missingDocs.length ? (
                <span className="chip bg-amber-50 text-amber-800 ring-amber-200">
                  {missingDocs.length} missing
                </span>
              ) : (
                <span className="chip bg-emerald-50 text-emerald-700 ring-emerald-200">
                  <CheckCircle2 className="h-3 w-3" /> Complete
                </span>
              )
            }
          >
            {claim.documents?.length ? (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
                {claim.documents.map((document) => (
                  <li
                    key={document.document_id}
                    className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                        <FileText className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {DOC_TYPE_LABELS[document.doc_type] || document.doc_type}
                        </p>
                        <p className="truncate text-[11px] text-slate-400">
                          {document.file_name}
                          {fileSize(document.size_bytes)
                            ? ` · ${fileSize(document.size_bytes)}`
                            : ""}
                          {document.uploaded_by ? ` · ${document.uploaded_by}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        className={`!px-2 !py-1.5 text-xs ${
                          document.verified ? "btn-primary" : "btn-secondary"
                        }`}
                        onClick={() => toggleVerify(document)}
                        disabled={verifyingId === document.document_id}
                        title={document.verified ? "Mark as unverified" : "Mark as verified"}
                      >
                        {verifyingId === document.document_id ? (
                          <Spinner className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {document.verified ? "Verified" : "Verify"}
                      </button>
                      {document.available ? (
                        <button
                          type="button"
                          className="btn-secondary !px-2.5 !py-1.5 text-xs"
                          onClick={() => handleDownload(document)}
                          disabled={downloadingId === document.document_id}
                        >
                          {downloadingId === document.document_id ? (
                            <Spinner className="h-3.5 w-3.5" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          Download
                        </button>
                      ) : (
                        <span className="chip bg-slate-50 text-slate-500 ring-slate-200">
                          Seed record · no file
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No documents uploaded.</p>
            )}

            {missingDocs.length > 0 && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                  Still needed from the customer
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {missingDocs.map((doc) => (
                    <span
                      key={doc}
                      className="chip bg-white text-amber-800 ring-amber-200"
                    >
                      {DOC_TYPE_SHORT[doc] || doc}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </SectionCard>
        </div>

        <aside className="space-y-5">
          <SectionCard title="Update status" subtitle="Changes are visible to the customer.">
            <form onSubmit={saveStatus} className="space-y-3">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-xs text-slate-500">Current status</span>
                <StatusBadge status={claim.status} size="sm" />
              </div>

              <div>
                <label htmlFor="status" className="label">
                  New status
                </label>
                <select
                  id="status"
                  className="input"
                  value={statusDraft}
                  onChange={(event) => setStatusDraft(event.target.value)}
                >
                  <optgroup label="In progress">
                    {OPEN_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {statusMeta(status).label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Closed">
                    {TERMINAL_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {statusMeta(status).label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label htmlFor="status-note" className="label">
                  Note (optional)
                </label>
                <textarea
                  id="status-note"
                  className="input min-h-20 resize-y text-sm"
                  placeholder="What should the customer know about this update?"
                  value={statusNote}
                  onChange={(event) => setStatusNote(event.target.value)}
                  maxLength={2000}
                />
              </div>

              {statusError && (
                <Alert variant="error">{statusError}</Alert>
              )}
              {statusSuccess && (
                <Alert variant="success">{statusSuccess}</Alert>
              )}

              <button
                type="submit"
                className="btn-primary w-full"
                disabled={statusSaving || !canSubmitStatus}
              >
                {statusSaving ? (
                  <>
                    <Spinner className="h-4 w-4" /> Saving...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4" /> Save update
                  </>
                )}
              </button>
              <p className="text-[11px] leading-relaxed text-slate-400">
                The status change appears on the customer timeline. This note is internal to the
                claims team.
              </p>
            </form>
          </SectionCard>

          <SectionCard title="Internal note" subtitle="Only the claims team can see this.">
            <form onSubmit={saveNote} className="space-y-3">
              <textarea
                className="input min-h-24 resize-y text-sm"
                placeholder="Assessment notes, follow-up, call summary..."
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={2000}
              />
              {noteError && <Alert variant="error">{noteError}</Alert>}
              {noteSuccess && <Alert variant="success">{noteSuccess}</Alert>}
              <button
                type="submit"
                className="btn-secondary w-full"
                disabled={noteSaving || note.trim().length === 0}
              >
                {noteSaving ? <Spinner className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}
                Add note
              </button>
            </form>
          </SectionCard>

          <SectionCard title="Flags" subtitle="Risk flags raised by the Phase 2 rules engine.">
            {flags.length ? (
              <ul className="space-y-2.5">
                {flags.map((flag) => (
                  <li key={flag} className="flex gap-2.5">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                      <ShieldAlert className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">
                        {FLAG_LABELS[flag] || flag}
                      </p>
                      <p className="text-xs leading-relaxed text-slate-500">
                        {FLAG_DESCRIPTIONS[flag] || "Flagged for review."}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">
                No flags on this claim. The rules engine found nothing unusual.
              </p>
            )}
          </SectionCard>

          <SectionCard title="SLA tracking" subtitle="Reminders and breach timers for this claim.">
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Reminders sent</dt>
                <dd className="font-semibold text-slate-900">{claim.reminders_sent ?? 0} of 3</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Last reminder</dt>
                <dd className="font-medium text-slate-800">
                  {claim.last_reminder_at ? formatDateTime(claim.last_reminder_at) : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Status since</dt>
                <dd className="font-medium text-slate-800">
                  {formatDateTime(claim.status_updated_at)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Breach</dt>
                <dd>
                  {claim.sla_breached_at ? (
                    <span className="chip bg-rose-50 text-rose-700 ring-rose-200">
                      Breached {formatDateTime(claim.sla_breached_at)}
                    </span>
                  ) : (
                    <span className="chip bg-emerald-50 text-emerald-700 ring-emerald-200">
                      Within SLA
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
              Reminder after 72h idle · auto-close 15 days after the third reminder · breach
              alert 48h after a claim enters review.
            </p>
          </SectionCard>

          <SectionCard title="Activity and audit" subtitle="Every change, including internal notes.">
            <Timeline events={claim.events || []} />
          </SectionCard>
        </aside>
      </div>
    </AppShell>
  );
}
