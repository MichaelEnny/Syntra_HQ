import { APP_NAME, idSchema } from "@repo/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConversationList } from "../../../../../components/conversations/ConversationList";
import { UsageMeter } from "../../../../../components/projects/UsageMeter";
import { getCurrentAccount } from "../../../../../lib/accounts/current";
import { listConversations } from "../../../../../lib/conversations/conversations";
import { getOwnedProject } from "../../../../../lib/projects/projects";
import { currentUsage } from "../../../../../lib/usage/usage";
import { createOwnerClient } from "../../../../../lib/supabase/owner";

export const metadata: Metadata = { title: `Conversations · ${APP_NAME}` };

export default async function ConversationsPage({ params }: { params: Promise<{ id: string }> }) {
  // Creates the account on the first signed-in visit, and reads the plan on the server.
  const { plan } = await getCurrentAccount();

  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  // The owner client: RLS returns the project and its conversations only to its owner.
  const owner = createOwnerClient();
  const project = await getOwnedProject(owner, id.data);
  if (!project) notFound();
  const firstPage = await listConversations(owner, project.id, null);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="truncate text-sm text-muted">{project.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Conversations</h1>
        <UsageMeter usage={currentUsage(project, plan, new Date())} className="mt-1" />
      </div>
      <ConversationList projectId={project.id} initial={firstPage} />
    </div>
  );
}
