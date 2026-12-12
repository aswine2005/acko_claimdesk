import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api } from "./api.js";

const STORAGE_KEY = "claimdesk.customer.session";
const AuthContext = createContext(null);

function readSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persist(next) {
  if (next) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  else sessionStorage.removeItem(STORAGE_KEY);
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession);

  const logout = useCallback(() => {
    const current = readSession();
    if (current?.refreshToken) {
      api("/api/auth/logout", {
        method: "POST",
        body: { refresh_token: current.refreshToken },
      }).catch(() => {});
    }
    persist(null);
    setSession(null);
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      persist(null);
      setSession(null);
    };
    window.addEventListener("claimdesk:unauthorized", onUnauthorized);
    return () => window.removeEventListener("claimdesk:unauthorized", onUnauthorized);
  }, []);

  const accept = useCallback((data) => {
    const next = {
      token: data.token,
      refreshToken: data.refresh_token,
      user: data.user,
      vehicles: data.vehicles || [],
    };
    persist(next);
    setSession(next);
    return next;
  }, []);

  const login = useCallback(
    async (email, password) => {
      const data = await api("/api/auth/login", {
        method: "POST",
        body: { email, password },
      });
      return accept(data);
    },
    [accept]
  );

  const signup = useCallback(
    async (payload) => {
      const data = await api("/api/auth/signup", {
        method: "POST",
        body: payload,
      });
      return accept(data);
    },
    [accept]
  );

  const updateVehicles = useCallback((vehicles) => {
    setSession((current) => {
      if (!current) return current;
      const next = { ...current, vehicles };
      persist(next);
      return next;
    });
  }, []);

  const reloadProfile = useCallback(async () => {
    if (!session?.token) return null;
    const data = await api("/api/customer/profile", { token: session.token });
    setSession((current) => {
      if (!current) return current;
      const next = { ...current, user: data.user, vehicles: data.vehicles || [] };
      persist(next);
      return next;
    });
    return data;
  }, [session?.token]);

  const refreshSession = useCallback(async () => {
    const current = readSession();
    if (!current?.refreshToken) return null;
    try {
      const data = await api("/api/auth/refresh", {
        method: "POST",
        body: { refresh_token: current.refreshToken },
      });
      return accept(data);
    } catch {
      return null;
    }
  }, [accept]);

  const value = useMemo(
    () => ({
      session,
      token: session?.token || null,
      user: session?.user || null,
      customer: session?.user || null,
      vehicles: session?.vehicles || [],
      // Backwards-compatible convenience for screens written in Phase 1.
      policy: session?.vehicles?.[0]?.policy || null,
      isLoggedIn: Boolean(session?.token),
      login,
      signup,
      logout,
      updateVehicles,
      reloadProfile,
      refreshSession,
    }),
    [
      session,
      login,
      signup,
      logout,
      updateVehicles,
      reloadProfile,
      refreshSession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

export function RequireAuth({ children }) {
  const { isLoggedIn } = useAuth();
  const location = useLocation();
  if (!isLoggedIn) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}
