import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  CarFront,
  CheckCircle2,
  Clock3,
  Download,
  ExternalLink,
  FileText,
  LifeBuoy,
  MapPin,
  MessageSquare,
  Paperclip,
  Phone,
  RefreshCw,
  ShieldAlert,
  UploadCloud,
  Wrench,
  X,
} from "lucide-react";
import {
  CLAIM_TYPE_LABELS,
  DOC_TYPES,
  DOC_TYPE_LABELS,
  DOC_TYPE_SHORT,
  REQUIRED_DOCUMENTS,
  TERMINAL_STATUSES,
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
import { api, downloadFile } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const EVENT_STYLES = {
  CLAIM_CREATED: { Icon: FileText, className: "bg-brand-50 text-brand-700" },
  DOCUMENTS_RECEIVED: { Icon: Paperclip, className: "bg-sky-50 text-sky-700" },
  DOCUMENTS_UPLOADED: { Icon: Paperclip, className: "bg-sky-50 text-sky-700" },
  STATUS_CHANGED: { Icon: RefreshCw, className: "bg-violet-50 text-violet-700" },
  NOTE: { Icon: MessageSquare, className: "bg-slate-50 text-slate-600" },
  ESTIMATE_UPDATED: { Icon: Wrench, className: "bg-amber-50 text-amber-700" },
  AGENT_MESSAGE: { Icon: MessageSquare, className: "bg-violet-50 text-violet-700" },
};

function Timeline({ events }) {
  if (!events?.length) {
    return <p className="text-sm text-slate-500">No updates yet.</p>;
  }
  return (
    <ol className="relative space-y-4">
      <span className="absolute bottom-3 left-[15px] top-3 w-px bg-slate-200" aria-hidden="true" />
      {events.map((event) => {
        const style = EVENT_STYLES[event.event_type] || {
          Icon: Clock3,
          className: "bg-slate-50 text-slate-600",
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
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm leading-relaxed text-slate-700">{event.message}</p>
                {event.to_status && <StatusBadge status={event.to_status} customer size="sm" />}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                {formatDateTime(event.created_at)}
                {event.actor_name ? ` · ${event.actor_name}` : ""}
              </p>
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
      <div className="h-40 animate-pulse rounded-2xl bg-white" />
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="h-80 animate-pulse rounded-2xl bg-white" />
        <div className="h-80 animate-pulse rounded-2xl bg-white" />
      </div>
    </div>
  );
}

export function ClaimDetail() {
  const { claimId } = useParams();
  const { token, policy } = useAuth();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const isNew = searchParams.get("new") === "1";

  const [claim, setClaim] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadingId, setDownloadingId] = useState(null);

  const [uploadDocType, setUploadDocType] = useState("OTHER");
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState("");
  const [deciding, setDeciding] = useState(false);
  const fileInputRef = useRef(null);

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const data = await api(`/api/customer/claims/${claimId}`, { token });
        setClaim(data.claim);
        setError("");
      } catch (err) {
        if (!silent) setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [claimId, token]
  );

  useEffect(() => {
    load();
    const interval = setInterval(() => load({ silent: true }), 20000);
    const onVisible = () => {
      if (document.visibilityState === "visible") load({ silent: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const meta = claim ? statusMeta(claim.status) : null;
  const requiredDocs = claim ? REQUIRED_DOCUMENTS[claim.claim_type] || [] : [];

  const missingDocs = useMemo(() => {
    if (!claim) return [];
    const provided = new Set([
      ...(claim.provided_documents || []),
      ...(claim.documents || []).map((doc) => doc.doc_type),
    ]);
    const computed = requiredDocs.filter((doc) => !provided.has(doc));
    return Array.from(new Set([...(claim.missing_documents || []), ...computed]));
  }, [claim, requiredDocs]);

  const canUpload = claim && !TERMINAL_STATUSES.includes(claim.status);

  useEffect(() => {
    if (missingDocs.length && uploadDocType === "OTHER") {
      setUploadDocType(missingDocs[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingDocs.length]);

  async function handleDownload(doc) {
    setDownloadingId(doc.document_id);
    try {
      await downloadFile(
        `/api/documents/${doc.document_id}/download`,
        token,
        doc.file_name
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setDownloadingId(null);
    }
  }

  async function decideNcb(decision) {
    setDeciding(true);
    setError("");
    try {
      await api(`/api/customer/claims/${claimId}/ncb-decision`, {
        method: "POST",
        token,
        body: { decision },
      });
      await load({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setDeciding(false);
    }
  }

  async function handleUpload(event) {
    event.preventDefault();
    if (!uploadFile) {
      setUploadError("Choose a file to upload.");
      return;
    }
    setUploading(true);
    setUploadError("");
    setUploadSuccess("");
    try {
      const form = new FormData();
      form.append("files", uploadFile);
      form.append("doc_types", JSON.stringify([uploadDocType]));
      await api(`/api/customer/claims/${claimId}/documents`, {
        method: "POST",
        token,
        formData: form,
      });
      setUploadSuccess("Document uploaded.");
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await load({ silent: true });
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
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
            <Link to="/claims" className="btn-primary">
              Back to claims
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!claim) return null;

  const garage = claim.garage;
  const vehicle = claim.policy?.vehicle;
  const breakdown = claim.payout_breakdown || null;
  const mapQuery = garage
    ? encodeURIComponent(`${garage.name}, ${garage.address}, ${garage.city} ${garage.pincode}`)
    : "";
  const uploadWarning = location.state?.uploadWarning;

  return (
    <AppShell>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            to="/claims"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            All claims
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{claim.claim_id}</h1>
            <StatusBadge status={claim.status} customer />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {CLAIM_TYPE_LABELS[claim.claim_type]} · Incident {formatDate(claim.incident_date)} ·
            Reported {formatDateTime(claim.reported_at)}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Last updated
          </p>
          <p className="text-sm font-semibold text-slate-700">
            {formatDateTime(claim.status_updated_at)}
          </p>
        </div>
      </div>

      {isNew && (
        <Alert variant="success" className="mt-5" title="Claim filed successfully">
          Your reference is <span className="font-bold">{claim.claim_id}</span>. Save it for
          future calls. We'll update this page as the claim moves.
        </Alert>
      )}
      {uploadWarning && (
        <Alert variant="warning" className="mt-3" title="Documents weren't uploaded">
          {uploadWarning}
        </Alert>
      )}
      {error && claim && (
        <Alert variant="error" className="mt-3">
          {error}
        </Alert>
      )}

      <section className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-brand-50/40 p-5 shadow-sm sm:p-6">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-700 text-white">
            <Clock3 className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">{meta.customerTitle}</h2>
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
              {meta.customerBody}
            </p>
          </div>
        </div>

        {meta.actionNeeded && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <span className="font-semibold">Action needed: </span>
              {meta.actionNeeded}
            </span>
          </div>
        )}
      </section>

      {claim.status === "CUSTOMER_CONFIRMATION_PENDING" && (
        <section className="mt-5 rounded-2xl border border-amber-300 bg-amber-50/80 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-amber-950">Your no-claim bonus is at stake</h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-amber-900/80">
                Repairing this claim would pay out about{" "}
                <span className="font-bold">{inr(claim.estimated_payable_inr)}</span>, but it may
                also forfeit your no-claim bonus worth{" "}
                <span className="font-bold">{inr(claim.ncb_stake_inr)}</span>. You can protect the
                bonus by withdrawing the claim, or continue if the repair matters more right now.
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => decideNcb("WITHDRAW")}
              disabled={deciding}
              className="flex flex-col items-start rounded-xl border border-emerald-300 bg-white px-4 py-3 text-left transition hover:border-emerald-400 hover:bg-emerald-50 disabled:opacity-60"
            >
              <span className="text-sm font-bold text-emerald-800">
                Protect my NCB and withdraw
              </span>
              <span className="mt-0.5 text-xs leading-relaxed text-slate-500">
                No payout for this claim. Your no-claim bonus is preserved.
              </span>
            </button>
            <button
              type="button"
              onClick={() => decideNcb("CONTINUE")}
              disabled={deciding}
              className="flex flex-col items-start rounded-xl border border-slate-300 bg-white px-4 py-3 text-left transition hover:border-brand-300 hover:bg-brand-50/60 disabled:opacity-60"
            >
              <span className="text-sm font-bold text-slate-900">
                Continue with the claim
              </span>
              <span className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Proceed with the repair and accept the impact on your bonus.
              </span>
            </button>
          </div>
          {deciding && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-900">
              <Spinner className="h-3.5 w-3.5" /> Saving your decision...
            </p>
          )}
        </section>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          <section className="card p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-slate-900">Claim timeline</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Every update the claims team shares with you.
            </p>
            <div className="mt-4">
              <Timeline events={claim.events} />
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Repair estimate</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  This is the garage estimate. The final payable amount is assessed by the
                  claims team.
                </p>
              </div>
              <span className="text-base font-bold text-slate-900">{inr(claim.gross_estimate_inr)}</span>
            </div>

            {claim.estimate_lines?.length ? (
              <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Part</th>
                      <th className="px-3 py-2 font-semibold">Description</th>
                      <th className="px-3 py-2 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {claim.estimate_lines.map((line) => (
                      <tr key={line.line_id}>
                        <td className="px-3 py-2.5 text-slate-500">
                          {line.part_type.charAt(0).toUpperCase() + line.part_type.slice(1)}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{line.description}</td>
                        <td className="px-3 py-2.5 text-right font-medium text-slate-900">
                          {inr(line.amount_inr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50/80">
                    <tr>
                      <td colSpan={2} className="px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Total estimate
                      </td>
                      <td className="px-3 py-2.5 text-right text-sm font-bold text-slate-900">
                        {inr(claim.gross_estimate_inr)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
                No repair estimate was added. The claims team will work with your garage.
              </div>
            )}
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">How the payout is calculated</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  Depreciation is applied by part, then the ₹
                  {breakdown?.deductible_inr ?? 1000} deductible. The payout can never exceed your IDV.
                </p>
              </div>
              <span className="shrink-0 text-base font-bold text-emerald-700">
                {inr(claim.estimated_payable_inr)}
              </span>
            </div>

            {breakdown?.lines?.length ? (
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
                    {breakdown.lines.map((line) => (
                      <tr key={line.line_no}>
                        <td className="px-3 py-2.5">
                          <span className="block font-medium text-slate-800">
                            {line.part_type.charAt(0).toUpperCase() + line.part_type.slice(1)}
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
                </table>
              </div>
            ) : breakdown?.is_theft ? (
              <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
                For a theft claim the payout is the IDV of {inr(claim.policy?.idv_inr)} less the
                deductible.
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                Add a repair estimate to see the depreciation breakdown.
              </p>
            )}

            <dl className="mt-4 space-y-1.5 rounded-xl bg-slate-50 px-4 py-3 text-sm">
              {breakdown && (
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Depreciated repair total</dt>
                  <dd className="font-medium text-slate-800">{inr(breakdown.depreciated_total_inr)}</dd>
                </div>
              )}
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Compulsory deductible</dt>
                <dd className="font-medium text-rose-700">
                  −{inr(breakdown?.deductible_inr ?? 1000)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-1.5">
                <dt className="font-semibold text-slate-900">Estimated payout</dt>
                <dd className="font-bold text-emerald-700">{inr(claim.estimated_payable_inr)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">IDV cap</dt>
                <dd className="font-medium text-slate-800">{inr(claim.policy?.idv_inr)}</dd>
              </div>
              {breakdown?.zero_dep_applied && (
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500">Zero-depreciation applied</dt>
                  <dd className="font-semibold text-brand-700">Yes</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Documents</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {claim.documents?.length || 0} file{claim.documents?.length === 1 ? "" : "s"} on
                  record
                </p>
              </div>
              {missingDocs.length > 0 && (
                <span className="chip bg-amber-50 text-amber-800 ring-amber-200">
                  {missingDocs.length} needed
                </span>
              )}
            </div>

            {claim.documents?.length ? (
              <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {claim.documents.map((doc) => (
                  <li key={doc.document_id} className="flex items-center justify-between gap-3 px-3 py-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                        <FileText className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {DOC_TYPE_LABELS[doc.doc_type] || doc.doc_type}
                        </p>
                        <p className="truncate text-[11px] text-slate-400">
                          {doc.available ? doc.file_name : "On record (seed data)"}
                        </p>
                      </div>
                    </div>
                    {doc.available ? (
                      <button
                        type="button"
                        onClick={() => handleDownload(doc)}
                        disabled={downloadingId === doc.document_id}
                        className="btn-secondary !px-2.5 !py-1.5 text-xs"
                      >
                        {downloadingId === doc.document_id ? (
                          <Spinner className="h-3.5 w-3.5" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        Download
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">No file</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-slate-500">No documents uploaded yet.</p>
            )}

            {missingDocs.length > 0 && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-3 text-sm text-amber-900">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                  Still needed
                </p>
                <p className="mt-1">
                  {missingDocs.map((doc) => DOC_TYPE_SHORT[doc] || doc).join(", ")}
                </p>
              </div>
            )}

            {canUpload ? (
              <form onSubmit={handleUpload} className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Add a document
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <select
                    className="input !py-2"
                    value={uploadDocType}
                    onChange={(event) => setUploadDocType(event.target.value)}
                  >
                    {DOC_TYPES.map((doc) => (
                      <option key={doc} value={doc}>
                        {DOC_TYPE_LABELS[doc]}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    className="input !py-1.5 text-xs file:mr-2 file:rounded-md file:border-0 file:bg-white file:px-2 file:py-1 file:text-xs file:font-semibold file:text-slate-600"
                    onChange={(event) => setUploadFile(event.target.files?.[0] || null)}
                  />
                  <button type="submit" className="btn-primary !px-3 !py-2 text-xs" disabled={uploading}>
                    {uploading ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : (
                      <UploadCloud className="h-3.5 w-3.5" />
                    )}
                    Upload
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  PDF, JPG or PNG · up to 10 MB per file.
                </p>
                {uploadError && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-rose-600">
                    <X className="h-3.5 w-3.5" /> {uploadError}
                  </p>
                )}
                {uploadSuccess && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> {uploadSuccess}
                  </p>
                )}
              </form>
            ) : (
              <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
                This claim is closed, so new documents can't be added. Contact the claims team
                if you need to reopen it.
              </p>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card p-5">
            <h2 className="text-sm font-semibold text-slate-900">What happens next</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{meta.next}</p>
            <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
              <RefreshCw className="h-3 w-3" />
              This page refreshes automatically.
            </div>
          </section>

          <section className="card p-5">
            <h2 className="text-sm font-semibold text-slate-900">Policy and vehicle</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <CarFront className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Vehicle</dt>
                  <dd className="font-medium text-slate-800">
                    {vehicle ? `${vehicle.make} ${vehicle.model}` : "—"}
                  </dd>
                  <dd className="text-xs text-slate-500">{claim.policy?.vehicle_registration}</dd>
                </div>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-400">Policy</dt>
                <dd className="font-medium text-slate-800">{claim.policy?.policy_number}</dd>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">IDV</dt>
                  <dd className="font-medium text-slate-800">{inr(claim.policy?.idv_inr)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-slate-400">Zero-dep</dt>
                  <dd className="font-medium text-slate-800">
                    {claim.policy?.zero_dep_addon ? "Included" : "Not included"}
                  </dd>
                </div>
              </div>
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="text-sm font-semibold text-slate-900">Garage</h2>
            {garage ? (
              <div className="mt-3">
                <p className="text-sm font-semibold text-slate-800">{garage.name}</p>
                <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-slate-500">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  {garage.address}, {garage.city} {garage.pincode}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span
                    className={`chip ${
                      garage.network
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                        : "bg-slate-50 text-slate-600 ring-slate-200"
                    }`}
                  >
                    {garage.network ? "Cashless network" : "Reimbursement"}
                  </span>
                  {garage.phone && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                      <Phone className="h-3 w-3" /> {garage.phone}
                    </span>
                  )}
                </div>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800"
                >
                  Open in Maps <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                No garage selected yet. The claims team will help you choose one.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
            <div className="flex items-center gap-2 text-brand-800">
              <LifeBuoy className="h-4 w-4" />
              <h2 className="text-sm font-semibold">Need help?</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-brand-900/70">
              Our claims team can explain the next step or help with a document.
            </p>
            <p className="mt-2 text-xs font-semibold text-brand-900">claims@claimdesk.local</p>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
