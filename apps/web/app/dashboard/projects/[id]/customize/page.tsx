import { APP_NAME, idSchema } from "@repo/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomizeForm } from "../../../../../components/customize/CustomizeForm";
import { installPath } from "../../../../../components/projects/format";
import { Button } from "../../../../../components/ui/Button";
import { getCurrentAccount } from "../../../../../lib/accounts/current";
import { getOwnedProject } from "../../../../../lib/projects/projects";
import { createOwnerClient } from "../../../../../lib/supabase/owner";
import { toWidgetConfig } from "../../../../../lib/widget/config";

export const metadata: Metadata = { title: `Customize · ${APP_NAME}` };

export default async function CustomizePage({ params }: { params: Promise<{ id: string }> }) {
  // Creates the account on the first visit and reads the plan (owner client, RLS).
  const { plan } = await getCurrentAccount();

  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  // The owner client: RLS returns the project and its config only to their owner.
  // Missing and not owned both give the not-found page.
  const owner = createOwnerClient();
  const project = await getOwnedProject(owner, id.data);
  if (!project) notFound();

  const { data, error } = await owner
    .from("widget_configs")
    .select("button_color, position, label, animation, header_text, show_badge")
    .eq("project_id", project.id)
    .maybeSingle();
  // Reaches error.tsx. Every project gets its config row when it's created.
  if (error) throw new Error(`Could not load the widget config: ${error.message}`);
  if (!data) throw new Error("The project has no widget config.");

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-sm text-muted">{project.name}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Customize</h1>
        </div>
        <Button variant="secondary" href={installPath(project.id)}>
          Install
        </Button>
      </div>
      <CustomizeForm projectId={project.id} plan={plan} config={toWidgetConfig(data)} />
    </div>
  );
}
