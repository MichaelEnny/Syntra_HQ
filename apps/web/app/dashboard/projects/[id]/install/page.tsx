import { APP_NAME, idSchema } from "@repo/shared";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CopySnippet } from "../../../../../components/install/CopySnippet";
import { InstallSteps } from "../../../../../components/install/InstallSteps";
import { appOrigin, installSnippet } from "../../../../../components/install/snippet";
import { knowledgePath } from "../../../../../components/projects/format";
import { Button } from "../../../../../components/ui/Button";
import { Card } from "../../../../../components/ui/Card";
import { getCurrentAccount } from "../../../../../lib/accounts/current";
import { getOwnedProject } from "../../../../../lib/projects/projects";
import { createOwnerClient } from "../../../../../lib/supabase/owner";

export const metadata: Metadata = { title: `Install · ${APP_NAME}` };

export default async function InstallPage({ params }: { params: Promise<{ id: string }> }) {
  // Creates the account on the first signed-in visit, like every dashboard page.
  await getCurrentAccount();

  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  // The owner client: RLS returns the project only to its owner. Missing and not
  // owned both give a 404.
  const project = await getOwnedProject(createOwnerClient(), id.data);
  if (!project) notFound();

  const origin = appOrigin(process.env.NEXT_PUBLIC_APP_URL, await headers());
  if (!origin) throw new Error("Could not work out the app's origin for the install tag.");

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-sm text-muted">{project.name}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Install</h1>
        </div>
        <Button variant="secondary" href={knowledgePath(project.id)}>
          Knowledge
        </Button>
      </div>
      <CopySnippet snippet={installSnippet(origin, project.publicKey)} />
      <Card className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted">Three steps</h2>
        <InstallSteps />
      </Card>
    </div>
  );
}
