import { APP_NAME, idSchema } from "@repo/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocalTime } from "../../../../../../components/conversations/LocalTime";
import { RefreshButton } from "../../../../../../components/conversations/RefreshButton";
import { Thread } from "../../../../../../components/conversations/Thread";
import { conversationsPath, messageCountLabel } from "../../../../../../components/conversations/format";
import { Button } from "../../../../../../components/ui/Button";
import { Card } from "../../../../../../components/ui/Card";
import { getCurrentAccount } from "../../../../../../lib/accounts/current";
import { getConversation } from "../../../../../../lib/conversations/conversations";
import { getOwnedProject } from "../../../../../../lib/projects/projects";
import { createOwnerClient } from "../../../../../../lib/supabase/owner";

export const metadata: Metadata = { title: `Conversation · ${APP_NAME}` };

type Props = { params: Promise<{ id: string; conversationId: string }> };

export default async function ConversationPage({ params }: Props) {
  await getCurrentAccount();

  const raw = await params;
  const projectId = idSchema.safeParse(raw.id);
  const conversationId = idSchema.safeParse(raw.conversationId);
  if (!projectId.success || !conversationId.success) notFound();

  // Owner client only: RLS hides other owners' projects and threads.
  const owner = createOwnerClient();
  const project = await getOwnedProject(owner, projectId.data);
  if (!project) notFound();
  const thread = await getConversation(owner, conversationId.data);
  // A conversation from another of the owner's projects doesn't belong under this URL.
  if (!thread || thread.conversation.projectId !== project.id) notFound();

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-sm text-muted">{project.name}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Conversation</h1>
          <p className="text-sm text-muted">
            {messageCountLabel(thread.messages.length)} · started <LocalTime iso={thread.conversation.createdAt} />
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" href={conversationsPath(project.id)}>
            All conversations
          </Button>
          <RefreshButton />
        </div>
      </div>
      <Card className="px-4 sm:px-6">
        <Thread messages={thread.messages} />
      </Card>
    </div>
  );
}
