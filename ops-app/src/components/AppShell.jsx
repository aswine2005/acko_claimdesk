import { LogOut } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { initials } from "@claimdesk/shared";
import { Brand } from "./Brand.jsx";
import { useAuth } from "../lib/auth.jsx";

export function AppShell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950 text-white">
        <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Brand light to="/queue" />
            <nav className="hidden items-center gap-1 sm:flex">
              <Link
                to="/queue"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
              >
                Claims queue
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-right sm:block">
              <span className="block text-xs font-semibold text-white">{user?.name}</span>
              <span className="block text-[10px] uppercase tracking-wide text-slate-500">
                Claims executive
              </span>
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
              {initials(user?.name)}
            </span>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate("/login", { replace: true });
              }}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-white"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6">{children}</main>

      <footer className="mx-auto flex w-full max-w-[1440px] flex-col gap-1 px-4 pb-8 pt-2 text-[11px] text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span>ClaimDesk Ops · synthetic demo data · Phase 1</span>
        <span>Internal use only. Do not share customer data outside the claims team.</span>
      </footer>
    </div>
  );
}
