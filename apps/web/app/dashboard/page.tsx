import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import { EmptyState } from "../../components/ui/EmptyState";
import { getCurrentAccount } from "../../lib/accounts/current";

export const metadata: Metadata = { title: `Projects · ${APP_NAME}` };

export default async function ProjectsPage() {
  // Creates the account on the first signed-in visit.
  await getCurrentAccount();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
      <EmptyState
        title="No projects yet"
        description="A project holds one website’s knowledge, widget and conversations."
      />
    </div>
  );
}
