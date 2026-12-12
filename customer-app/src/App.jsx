import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth } from "./lib/auth.jsx";
import { Login } from "./pages/Login.jsx";
import { Dashboard } from "./pages/Dashboard.jsx";
import { AddVehicle } from "./pages/AddVehicle.jsx";
import { NewClaim } from "./pages/NewClaim.jsx";
import { ClaimDetail } from "./pages/ClaimDetail.jsx";
import { NotFound } from "./pages/NotFound.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/claims"
        element={
          <RequireAuth>
            <Dashboard />
          </RequireAuth>
        }
      />
      <Route
        path="/vehicles/new"
        element={
          <RequireAuth>
            <AddVehicle />
          </RequireAuth>
        }
      />
      <Route
        path="/claims/new"
        element={
          <RequireAuth>
            <NewClaim />
          </RequireAuth>
        }
      />
      <Route
        path="/claims/:claimId"
        element={
          <RequireAuth>
            <ClaimDetail />
          </RequireAuth>
        }
      />
      <Route path="/" element={<Navigate to="/claims" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
