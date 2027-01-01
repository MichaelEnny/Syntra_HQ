import { Button } from "../../../../../components/ui/Button";
import { EmptyState } from "../../../../../components/ui/EmptyState";
import { DASHBOARD_PATH } from "../../../../../lib/auth/routes";

/** A missing project and someone else's project look the same. */
export default function ConversationsNotFound() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4">
      <EmptyState
        headingLevel={1}
        title="Project not found"
        description="It may have been deleted, or it belongs to another account."
        action={<Button href={DASHBOARD_PATH}>Back to projects</Button>}
      />
    </div>
  );
}
