import { APP_NAME, idSchema } from "@repo/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KnowledgeManager } from "../../../../../components/knowledge/KnowledgeManager";
import { SOURCE_COLUMNS, toKnowledgeSource } from "../../../../../components/knowledge/sources";
import { installPath } from "../../../../../components/projects/format";
import { Button } from "../../../../../components/ui/Button";
import { getCurrentAccount } from "../../../../../lib/accounts/current";
import { getOwnedProject } from "../../../../../lib/projects/projects";
import { createOwnerClient } from "../../../../../lib/supabase/owner";

export const metadata: Metadata = { title: `Knowledge · ${APP_NAME}` };

export default async function KnowledgePage({ params }: { params: Promise<{ id: string }> }) {
  // Creates the account on the first visit and reads the plan (owner client, RLS).
  const { plan } = await getCurrentAccount();

  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  // The owner client: RLS returns the project and its sources only to their owner.
  // Missing and not owned both give the not-found page.
  const owner = createOwnerClient();
  const project = await getOwnedProject(owner, id.data);
  if (!project) notFound();

  const { data, error } = await owner
    .from("knowledge_sources")
    .select(SOURCE_COLUMNS)
    .eq("project_id", project.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true });
  // Reaches error.tsx.
  if (error) throw new Error(`Could not load the knowledge sources: ${error.message}`);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-sm text-muted">{project.name}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Knowledge</h1>
        </div>
        <Button variant="secondary" href={installPath(project.id)}>
          Install
        </Button>
      </div>
      <KnowledgeManager projectId={project.id} plan={plan} sources={data.map(toKnowledgeSource)} />
    </div>
  );
}
