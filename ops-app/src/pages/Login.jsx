import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ClipboardCheck,
  Eye,
  EyeOff,
  FileSearch,
  History,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "../components/Brand.jsx";
import { Alert } from "../components/Alert.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { useAuth } from "../lib/auth.jsx";

const DEMO_EMAIL = "ops@claimdesk.local";

export function Login() {
  const { login, isLoggedIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (isLoggedIn) return <Navigate to="/queue" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email, password);
      const from = location.state?.from;
      navigate(from && from !== "/login" ? from : "/queue", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 lg:grid lg:grid-cols-[1fr_1.05fr]">
      <aside className="relative hidden overflow-hidden bg-slate-950 p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-brand-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 -left-24 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl" />

        <div className="relative">
          <Brand light to={null} />
        </div>

        <div className="relative max-w-lg">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-400" />
            Claims operations
          </p>
          <h1 className="text-4xl font-bold leading-[1.1] tracking-tight xl:text-[2.7rem]">
            The queue, under control.
          </h1>
          <p className="mt-5 text-[15px] leading-relaxed text-slate-400">
            One view of every claim, its documents, its estimate and its history.
            Make the next action obvious for claim number 200 of the day.
          </p>

          <ul className="mt-8 space-y-4">
            {[
              {
                Icon: FileSearch,
                title: "Search and filter fast",
                body: "Find by claim, policy, registration, customer or garage.",
              },
              {
                Icon: ClipboardCheck,
                title: "Act without losing context",
                body: "Status, estimate and notes sit next to the policy and documents.",
              },
              {
                Icon: History,
                title: "Every change is auditable",
                body: "Immutable history of who changed what, and when.",
              },
            ].map(({ Icon, title, body }) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/5 text-brand-300 ring-1 ring-inset ring-white/10">
                  <Icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="mt-0.5 block text-sm leading-relaxed text-slate-500">{body}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs leading-relaxed text-slate-600">
          Internal demo environment. All policies, customers and claims are synthetic.
        </p>
      </aside>

      <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Brand to="/login" />
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Ops sign in</h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Use your claims team account to open the queue.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
            {error && <Alert variant="error">{error}</Alert>}

            <div>
              <label htmlFor="email" className="label">
                Work email
              </label>
              <input
                id="email"
                type="email"
                className="input"
                placeholder="ops@claimdesk.local"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="username"
                required
              />
            </div>

            <div>
              <label htmlFor="password" className="label">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  className="input pr-10"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn-primary w-full" disabled={loading}>
              {loading ? (
                <>
                  <Spinner /> Signing in...
                </>
              ) : (
                <>
                  Open claims queue <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              Demo access
            </p>
            <p className="mt-1 text-sm text-slate-700">
              Email <span className="font-semibold">{DEMO_EMAIL}</span>
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              Password is set in <code className="rounded bg-slate-100 px-1 py-0.5">server/.env</code>{" "}
              as <code className="rounded bg-slate-100 px-1 py-0.5">OPS_DEMO_PASSWORD</code>. The
              demo default is documented in the README.
            </p>
            <button
              type="button"
              onClick={() => {
                setEmail(DEMO_EMAIL);
                setError("");
              }}
              className="btn-secondary mt-3 !px-3 !py-1.5 text-xs"
            >
              Fill demo email
            </button>
          </div>

          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-400">
            <Lock className="h-3.5 w-3.5" />
            Ops actions are role-protected and written to an audit trail.
          </p>
        </div>
      </main>
    </div>
  );
}
