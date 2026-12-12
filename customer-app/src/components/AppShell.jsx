import { LifeBuoy, LogOut } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { initials } from "@claimdesk/shared";
import { Brand } from "./Brand.jsx";
import { useAuth } from "../lib/auth.jsx";

export function AppShell({ children }) {
  const { customer, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Brand to="/claims" />
          <nav className="hidden items-center gap-1 sm:flex">
            <Link
              to="/claims"
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              My claims
            </Link>
            <Link
              to="/claims/new"
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              File a claim
            </Link>
          </nav>
          <div className="flex items-center gap-2">
            <span className="hidden text-right sm:block">
              <span className="block text-xs font-semibold text-slate-900">
                {customer?.full_name}
              </span>
              <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                Policyholder
              </span>
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800">
              {initials(customer?.full_name)}
            </span>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate("/login", { replace: true });
              }}
              className="btn-ghost !px-2"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-10">{children}</main>

      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 pb-10 pt-4 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span>ClaimDesk demo. Policies, vehicles and claims are synthetic.</span>
        <span className="inline-flex items-center gap-1.5">
          <LifeBuoy className="h-3.5 w-3.5" />
          claims@claimdesk.local
        </span>
      </footer>
    </div>
  );
}
