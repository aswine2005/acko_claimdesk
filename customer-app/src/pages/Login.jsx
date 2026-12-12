import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BadgeCheck,
  CarFront,
  Clock3,
  FileSearch,
  Lock,
  Mail,
  Sparkles,
  User,
} from "lucide-react";
import { Brand } from "../components/Brand.jsx";
import { Alert } from "../components/Alert.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { fieldError } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const DEMO_EMAIL = "arjun.mehta@example.com";
const DEMO_PASSWORD = "Claimdesk@123";

export function Login() {
  const { login, signup, isLoggedIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || "/claims";
  const [mode, setMode] = useState("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(false);

  if (isLoggedIn) return <Navigate to="/claims" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setDetails(null);
    setLoading(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
      } else {
        await signup({
          full_name: fullName.trim(),
          email: email.trim(),
          password,
          phone: phone.trim(),
        });
      }
      navigate(from, { replace: true });
    } catch (err) {
      setDetails(err.details || null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function useDemo() {
    setMode("login");
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    setError("");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto grid min-h-screen w-full max-w-6xl lg:grid-cols-[1.05fr_0.95fr]">
        <section className="hidden flex-col justify-between p-10 lg:flex xl:p-14">
          <Brand to="/login" />

          <div className="max-w-lg">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-100">
              <Sparkles className="h-3.5 w-3.5" />
              ClaimDesk for policyholders
            </span>
            <h1 className="mt-5 text-4xl font-bold leading-[1.08] tracking-tight text-slate-900">
              A calmer way through a
              <span className="text-brand-700"> bad car day.</span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              Register your car, file a claim in minutes and see the payout estimate
              before you commit. Every update lands in one place.
            </p>

            <div className="mt-8 space-y-4">
              {[
                {
                  icon: CarFront,
                  title: "All your cars, one account",
                  body: "Register each vehicle with its own policy. Switch between them when you file.",
                },
                {
                  icon: FileSearch,
                  title: "Know the number before you claim",
                  body: "See the depreciation, deductible and payout estimate up front, not weeks later.",
                },
                {
                  icon: Clock3,
                  title: "No chasing for updates",
                  body: "Status, missing documents and reminders are always on the claim timeline.",
                },
              ].map((item) => (
                <div key={item.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-brand-700 shadow-sm ring-1 ring-slate-200">
                    <item.icon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-slate-500">{item.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <p className="text-xs text-slate-400">
            ClaimDesk demo. All policies, vehicles and claims are synthetic.
          </p>
        </section>

        <section className="flex items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-6 lg:hidden">
              <Brand to="/login" />
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-slate-900">
                    {mode === "login" ? "Welcome back" : "Create your account"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {mode === "login"
                      ? "Sign in with the email you registered."
                      : "One account for every car you own."}
                  </p>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                  <Lock className="h-5 w-5" />
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError("");
                  }}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    mode === "login"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setError("");
                  }}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    mode === "signup"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Create account
                </button>
              </div>

              {error && (
                <Alert variant="error" className="mt-4">
                  {error}
                </Alert>
              )}

              <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
                {mode === "signup" && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Full name
                    </span>
                    <span className="relative block">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        className="input pl-9"
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                        placeholder="Arjun Mehta"
                        autoComplete="name"
                        required
                        minLength={2}
                      />
                    </span>
                    {fieldError(details, "full_name") && (
                      <span className="mt-1 block text-xs text-rose-600">
                        {fieldError(details, "full_name")}
                      </span>
                    )}
                  </label>
                )}

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Email
                  </span>
                  <span className="relative block">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      className="input pl-9"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="you@example.com"
                      autoComplete="email"
                      required
                    />
                  </span>
                  {fieldError(details, "email") && (
                    <span className="mt-1 block text-xs text-rose-600">
                      {fieldError(details, "email")}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Password
                  </span>
                  <input
                    type="password"
                    className="input"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    required
                    minLength={mode === "signup" ? 8 : 1}
                  />
                  {fieldError(details, "password") && (
                    <span className="mt-1 block text-xs text-rose-600">
                      {fieldError(details, "password")}
                    </span>
                  )}
                </label>

                {mode === "signup" && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Phone <span className="font-normal normal-case text-slate-400">(optional)</span>
                    </span>
                    <input
                      className="input"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="+91 98400 00000"
                      autoComplete="tel"
                    />
                  </label>
                )}

                <button type="submit" className="btn-primary w-full" disabled={loading}>
                  {loading ? (
                    <>
                      <Spinner className="h-4 w-4" />
                      {mode === "login" ? "Signing in..." : "Creating account..."}
                    </>
                  ) : (
                    <>
                      {mode === "login" ? "Sign in" : "Create account"}
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>

              {mode === "login" && (
                <button
                  type="button"
                  onClick={useDemo}
                  className="mt-4 flex w-full items-center justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-left transition hover:border-brand-300 hover:bg-brand-50/50"
                >
                  <span>
                    <span className="block text-xs font-semibold text-slate-800">
                      Try the seeded demo account
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      {DEMO_EMAIL} · {DEMO_PASSWORD}
                    </span>
                  </span>
                  <BadgeCheck className="h-4 w-4 text-brand-700" />
                </button>
              )}

              <p className="mt-5 text-center text-xs leading-relaxed text-slate-400">
                Passwords are hashed on the server. Sign-in attempts are rate-limited and
                accounts lock briefly after repeated failures.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
