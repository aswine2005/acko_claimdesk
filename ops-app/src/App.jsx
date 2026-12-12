import { Navigate, Route, Routes } from "react-router-dom";
import { RequireAuth } from "./lib/auth.jsx";
import { Login } from "./pages/Login.jsx";
import { Queue } from "./pages/Queue.jsx";
import { ClaimDetail } from "./pages/ClaimDetail.jsx";
import { NotFound } from "./pages/NotFound.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/queue"
        element={
          <RequireAuth>
            <Queue />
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
      <Route path="/" element={<Navigate to="/queue" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
