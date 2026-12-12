import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CarFront,
  Check,
  CircleDot,
  CloudRain,
  FileText,
  MapPin,
  Navigation,
  Paperclip,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  CLAIM_TYPES,
  CLAIM_TYPE_HINTS,
  CLAIM_TYPE_LABELS,
  DOC_TYPE_LABELS,
  PART_TYPE_LABELS,
  PART_TYPES,
  REQUIRED_DOCUMENTS,
  formatDate,
  inr,
  todayInputValue,
} from "@claimdesk/shared";
import { AppShell } from "../components/AppShell.jsx";
import { Alert } from "../components/Alert.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const STEP_LABELS = ["Vehicle", "Incident", "Garage", "Estimate", "Review"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ["application/pdf", "image/jpeg", "image/png"];

const TYPE_ICONS = {
  accident: ShieldAlert,
  theft: ShieldAlert,
  flood: CloudRain,
  glass: CircleDot,
};

function StepDots({ step }) {
  return (
    <ol className="flex items-center gap-1.5 sm:gap-3" aria-label="Claim steps">
      {STEP_LABELS.map((label, index) => {
        const number = index + 1;
        const done = number < step;
        const current = number === step;
        return (
          <li key={label} className="flex items-center gap-1.5 sm:gap-3">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold transition ${
                done
                  ? "bg-brand-700 text-white"
                  : current
                    ? "bg-brand-100 text-brand-800 ring-2 ring-brand-300"
                    : "bg-slate-100 text-slate-400"
              }`}
            >
              {done ? <Check className="h-3.5 w-3.5" /> : number}
            </span>
            <span
              className={`hidden text-xs font-semibold sm:block ${
                current ? "text-slate-900" : done ? "text-slate-600" : "text-slate-400"
              }`}
            >
              {label}
            </span>
            {number < STEP_LABELS.length && (
              <span className={`h-px w-3 sm:w-6 ${done ? "bg-brand-400" : "bg-slate-200"}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function emptyLine() {
  return { part_type: "metal", description: "", amount_inr: "" };
}

export function NewClaim() {
  const { token, customer, vehicles } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.vehicle_id ?? null);

  const [claimType, setClaimType] = useState("");
  const [incidentDate, setIncidentDate] = useState(todayInputValue());
  const [description, setDescription] = useState("");

  const [garage, setGarage] = useState(null);
  const [garages, setGarages] = useState([]);
  const [garageLoading, setGarageLoading] = useState(false);
  const [garageError, setGarageError] = useState("");
  const [garageSearch, setGarageSearch] = useState("");
  const [networkFilter, setNetworkFilter] = useState("all");
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);

  const [lines, setLines] = useState([emptyLine()]);
  const [docsProvided, setDocsProvided] = useState([]);
  const [files, setFiles] = useState([]);
  const [consent, setConsent] = useState(false);

  const debounceRef = useRef(null);
  const selectedVehicle =
    vehicles.find((item) => item.vehicle_id === vehicleId) || vehicles[0] || null;
  const policy = selectedVehicle?.policy || null;

  useEffect(() => {
    if (!vehicleId && vehicles.length) setVehicleId(vehicles[0].vehicle_id);
  }, [vehicleId, vehicles]);

  const requiredDocs = claimType ? REQUIRED_DOCUMENTS[claimType] || [] : [];
  const total = lines.reduce((sum, line) => sum + (Number(line.amount_inr) || 0), 0);
  const outsidePolicy =
    policy && incidentDate && (incidentDate < policy.start_date || incidentDate > policy.end_date);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  useEffect(() => {
    if (step !== 3) return undefined;
    const controller = new AbortController();

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setGarageLoading(true);
      setGarageError("");
      try {
        const params = new URLSearchParams();
        if (garageSearch.trim()) params.set("q", garageSearch.trim());
        if (networkFilter !== "all") params.set("network", networkFilter);
        if (coords) {
          params.set("lat", String(coords.lat));
          params.set("lng", String(coords.lng));
          params.set("radius_km", "75");
        }
        params.set("page_size", "60");
        const data = await api(`/api/garages?${params.toString()}`, {
          token,
          signal: controller.signal,
        });
        setGarages(data.garages || []);
      } catch (err) {
        if (err.name !== "AbortError") setGarageError(err.message);
      } finally {
        setGarageLoading(false);
      }
    }, 250);

    return () => {
      controller.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [step, garageSearch, networkFilter, coords, token]);

  const cleanedLines = useMemo(() => {
    return lines
      .map((line) => ({
        part_type: line.part_type,
        description: line.description.trim(),
        amount_inr: Number(line.amount_inr) || 0,
      }))
      .filter((line) => line.description || line.amount_inr > 0)
      .map((line) => ({
        ...line,
        description: line.description || PART_TYPE_LABELS[line.part_type] || "Repair item",
      }));
  }, [lines]);

  function updateLine(index, patch) {
    setLines((current) =>
      current.map((line, i) => (i === index ? { ...line, ...patch } : line))
    );
  }

  function removeLine(index) {
    setLines((current) => {
      if (current.length === 1) return [emptyLine()];
      return current.filter((_, i) => i !== index);
    });
  }

  function toggleDoc(doc) {
    setDocsProvided((current) =>
      current.includes(doc) ? current.filter((d) => d !== doc) : [...current, doc]
    );
  }

  function addFile(docType, file) {
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Upload a PDF, JPG or PNG file.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("Each file must be 10 MB or smaller.");
      return;
    }
    const replacing = files.some((item) => item.doc_type === docType);
    if (!replacing && files.length >= 10) {
      setError("You can attach up to 10 files at a time. Submit the claim and add more later.");
      return;
    }
    setError("");
    setFiles((current) => [
      ...current.filter((item) => item.doc_type !== docType),
      { key: `${docType}-${Date.now()}-${Math.random()}`, doc_type: docType, file },
    ]);
    if (!docsProvided.includes(docType)) {
      setDocsProvided((current) => [...current, docType]);
    }
  }

  function addOtherFiles(fileList) {
    const incoming = Array.from(fileList || []);
    if (files.length + incoming.length > 10) {
      setError("You can attach up to 10 files at a time. Submit the claim and add more later.");
      return;
    }
    for (const file of incoming) {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        setError("Upload PDF, JPG or PNG files only.");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError("Each file must be 10 MB or smaller.");
        return;
      }
      setFiles((current) => [
        ...current,
        { key: `OTHER-${Date.now()}-${Math.random()}`, doc_type: "OTHER", file },
      ]);
    }
    setError("");
  }

  function removeFile(key) {
    setFiles((current) => current.filter((item) => item.key !== key));
  }

  function fileForDoc(doc) {
    return files.find((item) => item.doc_type === doc);
  }

  function validateStep(current) {
    if (current === 1 && !selectedVehicle) {
      return "Add a vehicle and policy before filing a claim.";
    }
    if (current === 2) {
      if (!claimType) return "Choose what happened to your car.";
      if (!incidentDate) return "Choose the date of the incident.";
      if (incidentDate > todayInputValue()) return "The incident date cannot be in the future.";
      if (description.trim().length < 20) {
        return "Please describe what happened in at least 20 characters.";
      }
    }
    if (current === 3 && !garage) {
      return "Choose the garage handling the repair.";
    }
    if (current === 4) {
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        const hasContent = line.description.trim() || Number(line.amount_inr) > 0;
        if (!hasContent) continue;
        if (!line.description.trim()) return `Add a description for estimate line ${i + 1}.`;
        if (Number.isNaN(Number(line.amount_inr)) || Number(line.amount_inr) < 0) {
          return `Enter a valid amount for estimate line ${i + 1}.`;
        }
      }
    }
    if (current === 5 && !consent) {
      return "Please confirm that the information is accurate.";
    }
    return null;
  }

  function goNext() {
    const message = validateStep(step);
    if (message) {
      setError(message);
      return;
    }
    setError("");
    setStep((current) => Math.min(5, current + 1));
  }

  function goBack() {
    setError("");
    setStep((current) => Math.max(1, current - 1));
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setGarageError("Location is not available in this browser.");
      return;
    }
    setLocating(true);
    setGarageError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocating(false);
      },
      () => {
        setGarageError("We couldn't get your location. Search by city, area or pincode instead.");
        setLocating(false);
      },
      { timeout: 8000, maximumAge: 60000 }
    );
  }

  async function submitClaim() {
    const message = validateStep(5);
    if (message) {
      setError(message);
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const data = await api("/api/customer/claims", {
        method: "POST",
        token,
        body: {
          vehicle_id: selectedVehicle?.vehicle_id,
          claim_type: claimType,
          incident_date: incidentDate,
          description: description.trim(),
          garage_id: garage?.garage_id || null,
          estimate_lines: cleanedLines,
          documents_provided: docsProvided,
        },
      });

      let uploadWarning = "";
      if (files.length) {
        try {
          const form = new FormData();
          for (const item of files) form.append("files", item.file);
          form.append("doc_types", JSON.stringify(files.map((item) => item.doc_type)));
          await api(`/api/customer/claims/${data.claim.claim_id}/documents`, {
            method: "POST",
            token,
            formData: form,
          });
        } catch (err) {
          uploadWarning = `Your claim was submitted, but the documents didn't upload: ${err.message}`;
        }
      }

      navigate(`/claims/${data.claim.claim_id}?new=1`, {
        state: { uploadWarning },
      });
    } catch (err) {
      const detail = Array.isArray(err.details) ? err.details[0]?.message : "";
      setError(detail || err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const vehicle = policy?.vehicle;

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/claims"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to claims
          </Link>
          <StepDots step={step} />
        </div>

        <div className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-700">
            Step {step} of 5
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {step === 1 && "Let's start with your policy"}
            {step === 2 && "What happened?"}
            {step === 3 && "Where will the car be repaired?"}
            {step === 4 && "Estimate and documents"}
            {step === 5 && "Review and submit"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            {step === 1 && "Confirm the vehicle and cover this claim belongs to."}
            {step === 2 && "A clear description now helps us assess the claim faster."}
            {step === 3 && "Choose an in-network garage for cashless repair, or any garage you trust."}
            {step === 4 && "Add the garage estimate if you have it. It's okay to submit without one."}
            {step === 5 && "Check everything once. You can still add documents after filing."}
          </p>
        </div>

        {error && (
          <Alert variant="error" className="mt-5">
            {error}
          </Alert>
        )}

        <div className="mt-5">
          {step === 1 && vehicles.length === 0 && (
            <section className="card p-6 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                <CarFront className="h-6 w-6" />
              </span>
              <h2 className="mt-4 text-lg font-bold text-slate-900">Register a vehicle first</h2>
              <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-slate-500">
                A claim needs a car and an insurance policy on your account. It takes
                about two minutes to add one.
              </p>
              <Link to="/vehicles/new" className="btn-primary mt-5">
                <Plus className="h-4 w-4" /> Add vehicle and policy
              </Link>
            </section>
          )}

          {step === 1 && vehicles.length > 0 && (
            <div className="space-y-5">
              {vehicles.length > 1 && (
                <section className="card p-5 sm:p-6">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Which car are you claiming for?
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    You have {vehicles.length} vehicles on this account. Each has its own policy.
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {vehicles.map((item) => {
                      const active = selectedVehicle?.vehicle_id === item.vehicle_id;
                      return (
                        <button
                          key={item.vehicle_id}
                          type="button"
                          onClick={() => setVehicleId(item.vehicle_id)}
                          className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                            active
                              ? "border-brand-400 bg-brand-50/60 ring-2 ring-brand-100"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                              active ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            <CarFront className="h-4.5 w-4.5" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-slate-900">
                              {item.make} {item.model}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-slate-500">
                              {item.registration_number}
                              {item.policy?.policy_number ? ` · ${item.policy.policy_number}` : ""}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="card p-5 sm:p-6">
                <div className="flex items-start gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                    <ShieldCheck className="h-6 w-6" />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {vehicle ? `${vehicle.make} ${vehicle.model}` : "Your vehicle"}
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-500">
                      {vehicle?.registration_number || policy?.vehicle_registration} ·{" "}
                      {vehicle?.variant || ""} {vehicle?.year ? `· ${vehicle.year}` : ""}
                    </p>
                  </div>
                </div>

                <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-5 text-sm">
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Policy number
                    </dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">{policy?.policy_number}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Product
                    </dt>
                    <dd className="mt-0.5 truncate font-semibold text-slate-900">
                      {policy?.plan?.name || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Policyholder
                    </dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">{customer?.full_name}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Cover period
                    </dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {formatDate(policy?.start_date)} - {formatDate(policy?.end_date)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      IDV
                    </dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">{inr(policy?.idv_inr)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Zero-dep &amp; NCB
                    </dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {policy?.zero_dep_addon ? "Zero-dep" : "Depreciation applies"} · NCB{" "}
                      {policy?.ncb_percent ?? 0}%
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500">
                  Filing against the wrong policy is the most common delay. Check the
                  registration number above before continuing.
                </div>
              </section>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <section className="card p-5 sm:p-6">
                <h2 className="text-sm font-semibold text-slate-900">What happened?</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {CLAIM_TYPES.map((type) => {
                    const Icon = TYPE_ICONS[type] || ShieldAlert;
                    const selected = claimType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => {
                          setClaimType(type);
                          setDocsProvided((current) =>
                            current.filter((doc) =>
                              (REQUIRED_DOCUMENTS[type] || []).includes(doc)
                            )
                          );
                        }}
                        className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                          selected
                            ? "border-brand-400 bg-brand-50/70 ring-2 ring-brand-100"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                            selected ? "bg-brand-700 text-white" : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        <span>
                          <span className="block text-sm font-semibold text-slate-900">
                            {CLAIM_TYPE_LABELS[type]}
                          </span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
                            {CLAIM_TYPE_HINTS[type]}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="card p-5 sm:p-6">
                <div>
                  <label htmlFor="incident_date" className="label">
                    Date of incident
                  </label>
                  <input
                    id="incident_date"
                    type="date"
                    className="input"
                    value={incidentDate}
                    max={todayInputValue()}
                    onChange={(event) => setIncidentDate(event.target.value)}
                  />
                  {outsidePolicy && (
                    <p className="mt-2 text-xs font-medium text-amber-700">
                      This date falls outside your current policy period. You can still
                      file; the claims team will check cover.
                    </p>
                  )}
                </div>

                <div className="mt-4">
                  <label htmlFor="description" className="label">
                    What happened?
                  </label>
                  <textarea
                    id="description"
                    className="input min-h-32 resize-y"
                    placeholder="For example: Rear bumper hit by another car in the office parking lot. The car is driveable and no one was hurt."
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    maxLength={2000}
                  />
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
                    <span>Include where it happened and what was damaged.</span>
                    <span>{description.length}/2000</span>
                  </div>
                </div>
              </section>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <section className="card p-5 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Find a garage</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      In-network garages offer cashless repair. Others are reimbursement only.
                    </p>
                  </div>
                  <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                    {[
                      { value: "all", label: "All" },
                      { value: "true", label: "Cashless" },
                      { value: "false", label: "Outside" },
                    ].map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setNetworkFilter(option.value)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          networkFilter === option.value
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-slate-500 hover:text-slate-700"
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      className="input pl-9"
                      placeholder="Search area, city, pincode or garage"
                      value={garageSearch}
                      onChange={(event) => setGarageSearch(event.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={useMyLocation}
                    disabled={locating}
                    className="btn-secondary shrink-0"
                  >
                    {locating ? <Spinner className="h-4 w-4" /> : <Navigation className="h-4 w-4" />}
                    {coords ? "Location on" : "Use my location"}
                  </button>
                </div>

                {coords && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-700">
                    <Check className="h-3.5 w-3.5" />
                    Showing garages within 75 km, nearest first.
                    <button
                      type="button"
                      className="ml-1 font-semibold underline underline-offset-2"
                      onClick={() => setCoords(null)}
                    >
                      Clear
                    </button>
                  </p>
                )}

                {garageError && (
                  <Alert variant="warning" className="mt-4">
                    {garageError}
                  </Alert>
                )}

                <div className="mt-4 max-h-[26rem] space-y-2 overflow-y-auto pr-1">
                  {garageLoading ? (
                    <div className="space-y-2">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />
                      ))}
                    </div>
                  ) : garages.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-500">
                      No garages matched. Try a nearby city or clear the filters.
                    </div>
                  ) : (
                    garages.map((item) => {
                      const selected = garage?.garage_id === item.garage_id;
                      return (
                        <button
                          key={item.garage_id}
                          type="button"
                          onClick={() => setGarage(item)}
                          className={`flex w-full items-start justify-between gap-3 rounded-xl border p-4 text-left transition ${
                            selected
                              ? "border-brand-400 bg-brand-50/60 ring-2 ring-brand-100"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900">{item.name}</span>
                              {item.network ? (
                                <span className="chip bg-emerald-50 text-emerald-700 ring-emerald-200">
                                  Cashless
                                </span>
                              ) : (
                                <span className="chip bg-slate-50 text-slate-600 ring-slate-200">
                                  Reimbursement
                                </span>
                              )}
                            </span>
                            <span className="mt-1 block text-xs leading-relaxed text-slate-500">
                              {item.address}, {item.city} {item.pincode}
                            </span>
                            <span className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                              {item.rating ? <span>{item.rating} rating</span> : null}
                              {item.distance_km !== undefined ? (
                                <span>{item.distance_km} km away</span>
                              ) : null}
                              {item.phone ? <span>{item.phone}</span> : null}
                            </span>
                          </span>
                          <span
                            className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              selected
                                ? "border-brand-600 bg-brand-700 text-white"
                                : "border-slate-300 bg-white text-transparent"
                            }`}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </section>

              {garage && (
                <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-4 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                    Selected garage
                  </p>
                  <p className="mt-1 font-semibold text-brand-950">{garage.name}</p>
                  <p className="text-xs text-brand-800/80">
                    {garage.address}, {garage.city} {garage.pincode}
                  </p>
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <section className="card p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Repair estimate</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Add the garage's line items. You can also submit without an estimate.
                    </p>
                  </div>
                  <span className="text-sm font-bold text-slate-900">{inr(total)}</span>
                </div>

                <div className="mt-4 space-y-3">
                  {lines.map((line, index) => (
                    <div key={index} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                      <div className="grid gap-2 sm:grid-cols-[9rem_1fr_8rem_auto]">
                        <select
                          className="input !py-2"
                          value={line.part_type}
                          onChange={(event) => updateLine(index, { part_type: event.target.value })}
                          aria-label={`Part type for line ${index + 1}`}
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
                          value={line.description}
                          onChange={(event) => updateLine(index, { description: event.target.value })}
                          aria-label={`Description for line ${index + 1}`}
                        />
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                            ₹
                          </span>
                          <input
                            className="input !py-2 pl-7"
                            type="number"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={line.amount_inr}
                            onChange={(event) =>
                              updateLine(index, { amount_inr: event.target.value })
                            }
                            aria-label={`Amount for line ${index + 1}`}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(index)}
                          className="btn-ghost !px-2"
                          aria-label={`Remove estimate line ${index + 1}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setLines((current) => [...current, emptyLine()])}
                  className="btn-secondary mt-3 !py-2 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add another line
                </button>
              </section>

              <section className="card p-5 sm:p-6">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Supporting documents</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                    Tick what you already have. Attach a file now if it's handy - or upload
                    later from the claim page.
                  </p>
                </div>

                <div className="mt-4 space-y-2">
                  {requiredDocs.map((doc) => {
                    const attached = fileForDoc(doc);
                    const ticked = docsProvided.includes(doc);
                    return (
                      <div
                        key={doc}
                        className="flex flex-col gap-2 rounded-xl border border-slate-200 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <label className="flex min-w-0 cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-500"
                            checked={ticked}
                            onChange={() => toggleDoc(doc)}
                          />
                          <span>
                            <span className="block text-sm font-medium text-slate-800">
                              {DOC_TYPE_LABELS[doc]}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {attached ? attached.file.name : "Required for this claim type"}
                            </span>
                          </span>
                        </label>
                        <div className="flex items-center gap-2 sm:shrink-0">
                          <label className="btn-secondary cursor-pointer !px-3 !py-1.5 text-xs">
                            <Paperclip className="h-3.5 w-3.5" />
                            {attached ? "Replace" : "Attach"}
                            <input
                              type="file"
                              className="sr-only"
                              accept=".pdf,.jpg,.jpeg,.png"
                              onChange={(event) => {
                                addFile(doc, event.target.files?.[0]);
                                event.target.value = "";
                              }}
                            />
                          </label>
                          {attached && (
                            <button
                              type="button"
                              onClick={() => removeFile(attached.key)}
                              className="btn-ghost !px-1.5"
                              aria-label="Remove file"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-800">Other documents</p>
                      <p className="text-[11px] text-slate-400">
                        Anything else that helps - photos, invoices, correspondence.
                      </p>
                    </div>
                    <label className="btn-secondary cursor-pointer !px-3 !py-1.5 text-xs">
                      <UploadCloud className="h-3.5 w-3.5" />
                      Add files
                      <input
                        type="file"
                        className="sr-only"
                        accept=".pdf,.jpg,.jpeg,.png"
                        multiple
                        onChange={(event) => {
                          addOtherFiles(event.target.files);
                          event.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  {files.filter((item) => item.doc_type === "OTHER").length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {files
                        .filter((item) => item.doc_type === "OTHER")
                        .map((item) => (
                          <li
                            key={item.key}
                            className="flex items-center justify-between gap-2 text-xs text-slate-600"
                          >
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              <span className="truncate">{item.file.name}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => removeFile(item.key)}
                              className="text-slate-400 hover:text-rose-600"
                              aria-label="Remove file"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </div>

                {requiredDocs.length > 0 && (
                  <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                    Missing documents do not block submission. The claims team will ask
                    for anything needed.
                  </p>
                )}
              </section>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <section className="card p-5 sm:p-6">
                <h2 className="text-sm font-semibold text-slate-900">Claim summary</h2>
                <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Policy
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                      {policy?.policy_number} · {vehicle?.registration_number}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Claim type
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                      {CLAIM_TYPE_LABELS[claimType]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Incident date
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(incidentDate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Garage
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                      {garage?.name || "Not selected"}
                      {garage ? ` · ${garage.network ? "Cashless" : "Reimbursement"}` : ""}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Description
                    </dt>
                    <dd className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                      {description.trim()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Estimate
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                      {cleanedLines.length ? inr(total) : "Not added"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Documents
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                      {files.length
                        ? `${files.length} file${files.length === 1 ? "" : "s"} attached`
                        : docsProvided.length
                          ? `${docsProvided.length} marked as available`
                          : "None yet"}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="card p-5 sm:p-6">
                <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-500"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                  />
                  <span>
                    I confirm the information above is accurate to the best of my knowledge
                    and that the incident happened as described.
                  </span>
                </label>
              </section>
            </div>
          )}
        </div>

        <div className="sticky bottom-0 z-20 mt-6 flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/95 py-4 backdrop-blur">
          <button
            type="button"
            onClick={goBack}
            disabled={step === 1 || submitting}
            className="btn-secondary"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>

          {step < 5 ? (
            <button type="button" onClick={goNext} className="btn-primary">
              Continue
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submitClaim}
              disabled={submitting}
              className="btn-primary"
            >
              {submitting ? (
                <>
                  <Spinner className="h-4 w-4" /> Submitting...
                </>
              ) : (
                <>
                  Submit claim
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </AppShell>
  );
}
