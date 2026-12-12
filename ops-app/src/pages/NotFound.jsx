import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { AppShell } from "../components/AppShell.jsx";
import { EmptyState } from "../components/EmptyState.jsx";

export function NotFound() {
  return (
    <AppShell>
      <EmptyState
        icon={Compass}
        title="That page doesn't exist"
        body="The link may be old, or the claim reference might be wrong."
        action={
          <Link to="/queue" className="btn-primary">
            Back to the queue
          </Link>
        }
      />
    </AppShell>
  );
}
