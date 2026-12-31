import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import { ProjectsManager } from "../../components/projects/ProjectsManager";
import { getCurrentAccount } from "../../lib/accounts/current";
import { listProjects } from "../../lib/projects/projects";
import { createOwnerClient } from "../../lib/supabase/owner";

export const metadata: Metadata = { title: `Projects · ${APP_NAME}` };

export default async function ProjectsPage() {
  // Creates the account on the first signed-in visit, and reads the plan (owner client, RLS).
  const { plan } = await getCurrentAccount();
  // The owner client: RLS returns only this owner's projects. A failure reaches error.tsx.
  const projects = await listProjects(createOwnerClient());

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
      {/* The server's time decides "this month", so the server and browser renders agree. */}
      <ProjectsManager plan={plan} initialProjects={projects} now={new Date().toISOString()} />
    </div>
  );
}
