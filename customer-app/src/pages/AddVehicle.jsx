import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BadgeIndianRupee,
  CarFront,
  FileCheck2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { formatDate, inr, todayInputValue } from "@claimdesk/shared";
import { AppShell } from "../components/AppShell.jsx";
import { Alert } from "../components/Alert.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { api, fieldError } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const today = todayInputValue();
const nextYear = `${Number(today.slice(0, 4)) + 1}-${today.slice(5)}`;

export function AddVehicle() {
  const { token, updateVehicles } = useAuth();
  const navigate = useNavigate();
  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [details, setDetails] = useState(null);
  const [form, setForm] = useState({
    registration_number: "",
    make: "",
    model: "",
    variant: "",
    year: "",
    first_registration_date: "",
    policy_number: "",
    plan_code: "",
    idv_inr: "",
    start_date: today,
    end_date: nextYear,
    zero_dep_addon: false,
    ncb_percent: "",
    base_od_premium_inr: "",
  });

  useEffect(() => {
    let alive = true;
    api("/api/plans")
      .then((data) => {
        if (!alive) return;
        setPlans(data.plans || []);
        if (data.plans?.length) {
          const first = data.plans[0];
          setForm((current) => ({
            ...current,
            plan_code: first.plan_code,
            zero_dep_addon: Boolean(first.default_zero_dep),
            ncb_percent: String(first.default_ncb_percent ?? ""),
            base_od_premium_inr: String(first.default_base_od_premium_inr ?? ""),
          }));
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => alive && setLoadingPlans(false));
    return () => {
      alive = false;
    };
  }, []);

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.plan_code === form.plan_code) || null,
    [plans, form.plan_code]
  );

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function choosePlan(plan) {
    setForm((current) => ({
      ...current,
      plan_code: plan.plan_code,
      zero_dep_addon: plan.zero_dep_available ? Boolean(plan.default_zero_dep) : false,
      ncb_percent: String(plan.default_ncb_percent ?? ""),
      base_od_premium_inr: String(plan.default_base_od_premium_inr ?? ""),
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setDetails(null);
    setSaving(true);
    try {
      const data = await api("/api/customer/vehicles", {
        method: "POST",
        token,
        body: {
          ...form,
          year: form.year ? Number(form.year) : undefined,
          idv_inr: Number(form.idv_inr),
          ncb_percent: Number(form.ncb_percent || 0),
          base_od_premium_inr: Number(form.base_od_premium_inr || 0),
        },
      });
      updateVehicles(data.vehicles || []);
      navigate("/claims", { replace: true, state: { vehicleAdded: true } });
    } catch (err) {
      setDetails(err.details || null);
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl">
        <Link
          to="/claims"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to my claims
        </Link>

        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">
            Vehicle and policy
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Add a car to your account
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">
            Each car is registered once, with exactly one policy. Registration numbers are
            checked against every account, so the same car cannot be claimed twice.
          </p>
        </div>

        {error && (
          <Alert variant="error" className="mt-5" title="We couldn't add this vehicle">
            {error}
          </Alert>
        )}

        <form onSubmit={submit} className="mt-5 space-y-5">
          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <CarFront className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">Vehicle details</h2>
                <p className="text-xs text-slate-500">Exactly as printed on the RC.</p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Registration number
                </span>
                <input
                  className="input uppercase"
                  value={form.registration_number}
                  onChange={(event) => update("registration_number", event.target.value)}
                  placeholder="TN 09 AB 1234"
                  required
                />
                {fieldError(details, "registration_number") && (
                  <span className="mt-1 block text-xs text-rose-600">
                    {fieldError(details, "registration_number")}
                  </span>
                )}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Make
                </span>
                <input
                  className="input"
                  value={form.make}
                  onChange={(event) => update("make", event.target.value)}
                  placeholder="Maruti Suzuki"
                  required
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Model
                </span>
                <input
                  className="input"
                  value={form.model}
                  onChange={(event) => update("model", event.target.value)}
                  placeholder="Baleno"
                  required
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Variant
                </span>
                <input
                  className="input"
                  value={form.variant}
                  onChange={(event) => update("variant", event.target.value)}
                  placeholder="Zeta"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Year
                </span>
                <input
                  type="number"
                  className="input"
                  value={form.year}
                  onChange={(event) => update("year", event.target.value)}
                  placeholder="2021"
                  min="1980"
                  max="2100"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  First registration date
                </span>
                <input
                  type="date"
                  className="input"
                  value={form.first_registration_date}
                  onChange={(event) => update("first_registration_date", event.target.value)}
                  max={today}
                  required
                />
                <span className="mt-1 block text-[11px] text-slate-400">
                  Used to calculate metal-part depreciation on the incident date.
                </span>
              </label>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">Policy details</h2>
                <p className="text-xs text-slate-500">One policy is linked to this car.</p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Policy number
                </span>
                <input
                  className="input uppercase"
                  value={form.policy_number}
                  onChange={(event) => update("policy_number", event.target.value)}
                  placeholder="MP-1014"
                  required
                />
                {fieldError(details, "policy_number") && (
                  <span className="mt-1 block text-xs text-rose-600">
                    {fieldError(details, "policy_number")}
                  </span>
                )}
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  IDV
                </span>
                <span className="relative block">
                  <BadgeIndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="number"
                    className="input pl-9"
                    value={form.idv_inr}
                    onChange={(event) => update("idv_inr", event.target.value)}
                    placeholder="650000"
                    min="1000"
                    required
                  />
                </span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Policy start
                </span>
                <input
                  type="date"
                  className="input"
                  value={form.start_date}
                  onChange={(event) => update("start_date", event.target.value)}
                  required
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Policy end
                </span>
                <input
                  type="date"
                  className="input"
                  value={form.end_date}
                  onChange={(event) => update("end_date", event.target.value)}
                  required
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  NCB %
                </span>
                <input
                  type="number"
                  className="input"
                  value={form.ncb_percent}
                  onChange={(event) => update("ncb_percent", event.target.value)}
                  min="0"
                  max="100"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Base OD premium
                </span>
                <input
                  type="number"
                  className="input"
                  value={form.base_od_premium_inr}
                  onChange={(event) => update("base_od_premium_inr", event.target.value)}
                  min="0"
                />
              </label>
            </div>

            <div className="mt-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Insurance product
              </p>
              {loadingPlans ? (
                <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
                  <Spinner className="h-4 w-4" /> Loading products...
                </p>
              ) : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {plans.map((plan) => {
                    const active = form.plan_code === plan.plan_code;
                    return (
                      <button
                        key={plan.plan_code}
                        type="button"
                        onClick={() => choosePlan(plan)}
                        className={`rounded-2xl border p-4 text-left transition ${
                          active
                            ? "border-brand-500 bg-brand-50/60 ring-2 ring-brand-200"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-bold text-slate-900">{plan.name}</p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              plan.coverage_type === "third_party"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {plan.coverage_type === "third_party" ? "Third party" : "Own damage"}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                          {plan.description}
                        </p>
                        {plan.zero_dep_available && (
                          <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-700">
                            <Sparkles className="h-3 w-3" /> Zero-dep available
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <label
              className={`mt-4 flex items-start gap-3 rounded-xl border px-4 py-3 ${
                selectedPlan?.zero_dep_available
                  ? "border-slate-200 bg-slate-50"
                  : "border-slate-100 bg-slate-50/60 opacity-70"
              }`}
            >
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-700"
                checked={form.zero_dep_addon}
                onChange={(event) => update("zero_dep_addon", event.target.checked)}
                disabled={!selectedPlan?.zero_dep_available}
              />
              <span>
                <span className="block text-sm font-semibold text-slate-900">
                  Add zero-depreciation cover
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  Waives depreciation for the first two approved claims in this policy year.
                  {!selectedPlan?.zero_dep_available && " Not available on this product."}
                </span>
              </span>
            </label>
          </section>

          {form.idv_inr && form.start_date && form.end_date && (
            <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                <FileCheck2 className="h-4 w-4 text-emerald-600" />
                Ready to register
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                {form.registration_number || "Your car"} · {form.policy_number || "Policy"} ·{" "}
                {inr(Number(form.idv_inr))} IDV · {formatDate(form.start_date)} to{" "}
                {formatDate(form.end_date)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            <Link to="/claims" className="btn-ghost">
              Cancel
            </Link>
            <button type="submit" className="btn-primary" disabled={saving || loadingPlans}>
              {saving ? (
                <>
                  <Spinner className="h-4 w-4" /> Adding vehicle...
                </>
              ) : (
                <>
                  Add vehicle <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
