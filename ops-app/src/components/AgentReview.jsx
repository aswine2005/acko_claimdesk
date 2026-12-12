import { useEffect, useState } from "react";
import {
  Bot,
  Check,
  ChevronDown,
  ClipboardList,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { formatDateTime, statusMeta } from "@claimdesk/shared";
import { Alert } from "./Alert.jsx";
import { Spinner } from "./Spinner.jsx";
import { api } from "../lib/api.js";

function ToolTrace({ toolCalls }) {
  if (!toolCalls?.length) return null;
  return (
    <details className="mt-3 rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <ClipboardList className="h-3.5 w-3.5" />
          {toolCalls.length} tool {toolCalls.length === 1 ? "call" : "calls"} used
        </span>
        <ChevronDown className="h-3.5 w-3.5" />
      </summary>
      <ol className="space-y-2 border-t border-slate-100 p-3">
        {toolCalls.map((call, index) => (
          <li key={`${call.name}-${index}`} className="rounded-lg bg-slate-50 px-2.5 py-2">
            <p className="text-[11px] font-semibold text-slate-700">
              {index + 1}. {call.name}
              {call.fallback ? (
                <span className="ml-1.5 font-normal text-amber-700">fallback evidence</span>
              ) : null}
            </p>
            <details className="mt-1">
              <summary className="cursor-pointer text-[10px] uppercase tracking-wide text-slate-400">
                Arguments and result
              </summary>
              <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded bg-white p-2 text-[10px] leading-relaxed text-slate-600">
                {JSON.stringify({ arguments: call.arguments, result: call.result }, null, 2)}
              </pre>
            </details>
          </li>
        ))}
      </ol>
    </details>
  );
}

function RunCard({ run, message, setMessage, onApply, onReject, busyAction }) {
  const decided = run.status !== "DRAFT";
  const tone =
    run.recommended_status === "FAST_TRACK_APPROVED"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
      : run.recommended_status === "REJECT_RECOMMENDED"
        ? "bg-rose-50 text-rose-700 ring-rose-200"
        : run.recommended_status === "DOCS_PENDING"
          ? "bg-amber-50 text-amber-800 ring-amber-200"
          : "bg-violet-50 text-violet-700 ring-violet-200";

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`chip ${tone}`}>{run.recommendation}</span>
          <span className="chip bg-white text-slate-600 ring-slate-200">
            {statusMeta(run.recommended_status).label}
          </span>
          <span className="chip bg-white text-slate-500 ring-slate-200">
            {run.confidence} confidence
          </span>
          {run.escalate && (
            <span className="chip bg-amber-50 text-amber-800 ring-amber-200">
              <ShieldAlert className="h-3 w-3" /> Human check
            </span>
          )}
        </div>
        <span className="text-[10px] text-slate-400">{formatDateTime(run.created_at)}</span>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-slate-700">{run.summary}</p>

      {run.reasons?.length ? (
        <ul className="mt-2 space-y-1.5">
          {run.reasons.map((reason, index) => (
            <li key={index} className="flex gap-2 text-xs leading-relaxed text-slate-600">
              <span className="mt-0.5 shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-700 ring-1 ring-brand-100">
                {reason.clause}
              </span>
              <span>{reason.finding}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {run.guardrail_note && (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-900">
          <strong>Guardrail:</strong> {run.guardrail_note}
        </p>
      )}
      {run.escalation_reason && (
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
          <strong>Needs a human:</strong> {run.escalation_reason}
        </p>
      )}

      <div className="mt-3">
        <label className="label" htmlFor={`agent-message-${run.run_id}`}>
          Draft customer message
        </label>
        <textarea
          id={`agent-message-${run.run_id}`}
          className="input min-h-20 resize-y bg-white text-sm"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={4000}
          disabled={decided}
          placeholder={
            run.recommended_status === "REJECT_RECOMMENDED"
              ? "No automatic rejection message. A human must decide first."
              : "Edit the copilot's draft before applying it."
          }
        />
        <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
          Applying writes this message to the customer timeline and notification outbox. The
          copilot cannot do this by itself.
        </p>
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
        <strong>Next:</strong> {run.next_action}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {decided ? (
          <span className="chip bg-white text-slate-500 ring-slate-200">
            {run.status === "APPLIED" ? (
              <>
                <Check className="h-3 w-3" /> Applied by {run.decided_by}
              </>
            ) : (
              <>
                <X className="h-3 w-3" /> Discarded by {run.decided_by}
              </>
            )}
          </span>
        ) : (
          <>
            <button
              type="button"
              className="btn-primary !px-3 !py-2 text-xs"
              onClick={onApply}
              disabled={busyAction}
            >
              {busyAction === "apply" ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Approve &amp; apply
            </button>
            <button
              type="button"
              className="btn-secondary !px-3 !py-2 text-xs"
              onClick={onReject}
              disabled={busyAction}
            >
              {busyAction === "reject" ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <X className="h-3.5 w-3.5" />
              )}
              Discard draft
            </button>
          </>
        )}
      </div>

      <ToolTrace toolCalls={run.tool_calls} />
    </div>
  );
}

export function AgentReview({ claim, token, onClaimUpdate }) {
  const [state, setState] = useState({
    loading: true,
    configured: false,
    model: "",
    eligible: false,
    reason: "",
    runs: [],
  });
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [activeRun, setActiveRun] = useState(null);
  const [message, setMessage] = useState("");
  const [busyAction, setBusyAction] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setState((current) => ({ ...current, loading: true }));
      try {
        const data = await api(`/api/ops/claims/${claim.claim_id}/agent/runs`, { token });
        if (cancelled) return;
        setState({
          loading: false,
          configured: data.configured,
          model: data.model,
          eligible: data.eligible,
          reason: data.reason || "",
          runs: data.runs || [],
        });
        const latest = data.runs?.find((run) => run.recommended_status);
        if (latest?.status === "DRAFT") {
          setActiveRun(latest);
          setMessage(latest.draft_customer_message || "");
        } else if (latest) {
          setActiveRun(latest);
          setMessage(latest.customer_message || "");
        }
      } catch (err) {
        if (!cancelled) {
          setState((current) => ({ ...current, loading: false }));
          setError(err.message);
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [claim.claim_id, token]);

  async function refreshRuns() {
    const data = await api(`/api/ops/claims/${claim.claim_id}/agent/runs`, { token });
    setState({
      loading: false,
      configured: data.configured,
      model: data.model,
      eligible: data.eligible,
      reason: data.reason || "",
      runs: data.runs || [],
    });
    return data;
  }

  async function runReview() {
    setRunning(true);
    setError("");
    setSuccess("");
    try {
      const data = await api(`/api/ops/claims/${claim.claim_id}/agent/review`, {
        method: "POST",
        token,
      });
      setActiveRun(data.run);
      setMessage(data.run.draft_customer_message || "");
      await refreshRuns();
      setSuccess(
        "The copilot finished. Review its evidence, edit the customer message if needed, then approve or discard it."
      );
    } catch (err) {
      setError(err.message);
      try {
        await refreshRuns();
      } catch {
        // Keep the original error.
      }
    } finally {
      setRunning(false);
    }
  }

  async function applyDraft() {
    if (!activeRun) return;
    const confirmed = window.confirm(
      `Apply this copilot draft?\n\nStatus: ${statusMeta(activeRun.recommended_status).label}\n\n` +
        "This will change the claim status if it is different and send the edited message to the customer. " +
        "Only do this after checking the evidence."
    );
    if (!confirmed) return;
    setBusyAction("apply");
    setError("");
    setSuccess("");
    try {
      const data = await api(
        `/api/ops/claims/${claim.claim_id}/agent/runs/${activeRun.run_id}/apply`,
        {
          method: "POST",
          token,
          body: {
            customer_message: message,
            apply_status: activeRun.recommended_status !== claim.status,
          },
        }
      );
      setActiveRun(data.run);
      if (data.claim) onClaimUpdate?.(data.claim);
      await refreshRuns();
      setSuccess("Copilot draft approved and applied. The customer timeline now shows the message.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction("");
    }
  }

  async function discardDraft() {
    if (!activeRun) return;
    const confirmed = window.confirm("Discard this copilot draft? The claim will not change.");
    if (!confirmed) return;
    setBusyAction("reject");
    setError("");
    setSuccess("");
    try {
      const data = await api(
        `/api/ops/claims/${claim.claim_id}/agent/runs/${activeRun.run_id}/reject`,
        {
          method: "POST",
          token,
          body: { reason: "Ops executive discarded the draft." },
        }
      );
      setActiveRun(data.run);
      await refreshRuns();
      setSuccess("Draft discarded. No claim data or customer message was changed.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyAction("");
    }
  }

  if (!state.eligible && !(state.runs || []).length) return null;

  return (
    <section className="card overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-gradient-to-br from-violet-50 to-white px-5 py-4">
        <div>
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
              <Bot className="h-4 w-4" />
            </span>
            Review copilot
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Investigates with read-only tools and drafts a recommendation. It never approves,
            rejects or changes a claim on its own.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary shrink-0 !px-3 !py-2 text-xs"
          onClick={runReview}
          disabled={running || !state.eligible || !state.configured}
          title={
            !state.configured
              ? "Add GROQ_API_KEY to server/.env"
              : !state.eligible
                ? state.reason
                : "Run the review copilot"
          }
        >
          {running ? (
            <Spinner className="h-3.5 w-3.5" />
          ) : activeRun ? (
            <RefreshCw className="h-3.5 w-3.5" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {running ? "Reviewing..." : activeRun ? "Run again" : "Ask copilot to review"}
        </button>
      </div>

      <div className="space-y-3 p-5">
        {!state.configured && (
          <Alert variant="warning" title="Copilot not configured">
            Add <code className="rounded bg-white px-1 py-0.5 text-[11px]">GROQ_API_KEY</code> to{" "}
            <code className="rounded bg-white px-1 py-0.5 text-[11px]">server/.env</code>, then
            restart the API. The rest of ClaimDesk works without it.
          </Alert>
        )}
        {!state.eligible && state.reason && (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
            {state.reason}
          </p>
        )}
        {running && (
          <div className="flex items-center gap-2 rounded-xl bg-violet-50 px-3 py-2 text-xs text-violet-800">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Reading the claim, policy and history with tools. Every call will be shown here.
          </div>
        )}
        {error && <Alert variant="error">{error}</Alert>}
        {success && <Alert variant="success">{success}</Alert>}
        {state.runs?.[0]?.status === "FAILED" && (
          <Alert variant="warning" title="Last copilot attempt failed">
            {state.runs[0].error_text || "The copilot could not complete the review. Try again."}
          </Alert>
        )}

        {activeRun ? (
          <RunCard
            run={activeRun}
            message={message}
            setMessage={setMessage}
            onApply={applyDraft}
            onReject={discardDraft}
            busyAction={busyAction}
          />
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 px-4 py-5 text-center">
            <MessageSquare className="mx-auto h-5 w-5 text-slate-300" />
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              No copilot review yet. It will read the policy, claim history, payout and flags
              before drafting anything.
            </p>
          </div>
        )}

        {state.runs?.length > 1 && (
          <details className="rounded-xl border border-slate-200">
            <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-slate-600">
              Earlier copilot runs ({state.runs.length - 1})
            </summary>
            <ul className="divide-y divide-slate-100">
              {state.runs.slice(1).map((run) => (
                <li key={run.run_id} className="px-3 py-2 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">
                    {run.recommendation || "Failed copilot run"}
                  </span>{" "}
                  ·{" "}
                  {run.recommended_status
                    ? statusMeta(run.recommended_status).label
                    : "No recommendation"}{" "}
                  · {run.status.toLowerCase()} · {formatDateTime(run.created_at)}
                </li>
              ))}
            </ul>
          </details>
        )}

        {state.configured && state.model && (
          <p className="text-[10px] leading-relaxed text-slate-400">
            Model: {state.model}. Tool calls and the human decision are audited.
          </p>
        )}
      </div>
    </section>
  );
}
