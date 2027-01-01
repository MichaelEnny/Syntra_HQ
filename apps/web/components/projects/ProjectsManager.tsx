"use client";

import { MAX_PROJECT_NAME_CHARS, type Plan, type Project } from "@repo/shared";
import { useState, type FormEvent } from "react";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";
import { Input } from "../ui/Input";
import * as api from "./api";
import { currentUsage } from "../../lib/usage/usage";
import { conversationsPath, customizePath, formatCreated, installPath, knowledgePath, projectLimitMessage } from "./format";
import { UsageMeter } from "./UsageMeter";

/** Trimmed and within the limit, or the reason it isn't. */
function checkName(raw: string): { name: string } | { error: string } {
  const name = raw.trim();
  if (!name) return { error: "Enter a name." };
  if (name.length > MAX_PROJECT_NAME_CHARS) {
    return { error: `Use ${MAX_PROJECT_NAME_CHARS} characters or fewer.` };
  }
  return { name };
}

function CreateProjectForm({ plan, onCreated }: { plan: Plan; onCreated: (project: Project) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [limitReached, setLimitReached] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = checkName(name);
    if ("error" in checked) return setError(checked.error);
    setBusy(true);
    setError(undefined);
    setLimitReached(false);
    const result = await api.createProject(checked.name);
    setBusy(false);
    if (result.ok) {
      setName("");
      onCreated(result.data);
    } else if (result.code === "plan_limit_reached") {
      setLimitReached(true);
    } else {
      setError(result.message);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
        <div className="min-w-0 flex-1">
          <Input
            label="New project"
            name="name"
            placeholder="My website"
            value={name}
            maxLength={MAX_PROJECT_NAME_CHARS}
            onChange={(event) => setName(event.target.value)}
            error={error}
          />
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? "Creating…" : "Create project"}
        </Button>
      </form>
      {limitReached && (
        <p role="status" className="mt-3 text-sm">
          {projectLimitMessage(plan)} Delete a project to create another.
        </p>
      )}
    </Card>
  );
}

function ProjectRow({
  project,
  plan,
  now,
  onRenamed,
  onDeleted,
}: {
  project: Project;
  plan: Plan;
  /** The server's time when the page was rendered (ISO), so server and browser agree on the month. */
  now: string;
  onRenamed: (project: Project) => void;
  onDeleted: (id: string) => void;
}) {
  const [mode, setMode] = useState<"view" | "rename" | "confirm-delete">("view");
  const [draft, setDraft] = useState(project.name);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  function show(next: typeof mode) {
    setError(undefined);
    setDraft(project.name);
    setMode(next);
  }

  async function saveName(event: FormEvent) {
    event.preventDefault();
    const checked = checkName(draft);
    if ("error" in checked) return setError(checked.error);
    if (checked.name === project.name) return show("view");
    setBusy(true);
    const result = await api.renameProject(project.id, checked.name);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onRenamed(result.data);
    setMode("view");
  }

  async function confirmDelete() {
    setBusy(true);
    const result = await api.deleteProject(project.id);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onDeleted(project.id);
  }

  return (
    <li>
      <Card className="flex min-w-0 flex-col gap-3">
        {mode === "rename" ? (
          <form onSubmit={saveName} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
            <div className="min-w-0 flex-1">
              <Input
                label="Project name"
                value={draft}
                maxLength={MAX_PROJECT_NAME_CHARS}
                autoFocus
                onChange={(event) => setDraft(event.target.value)}
                error={error}
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </Button>
              <Button variant="ghost" onClick={() => show("view")} disabled={busy}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              {/* Project names are owner input: rendered as text. */}
              <h2 className="truncate text-base font-semibold">{project.name}</h2>
              <p className="text-sm text-muted">Created {formatCreated(project.createdAt)}</p>
              <UsageMeter usage={currentUsage(project, plan, new Date(now))} className="mt-2" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" href={conversationsPath(project.id)}>
                Conversations
              </Button>
              <Button variant="secondary" href={knowledgePath(project.id)}>
                Knowledge
              </Button>
              <Button variant="secondary" href={installPath(project.id)}>
                Install
              </Button>
              <Button variant="secondary" href={customizePath(project.id)}>
                Customize
              </Button>
              <Button variant="ghost" onClick={() => show("rename")} aria-label={`Rename ${project.name}`}>
                Rename
              </Button>
              <Button variant="ghost" onClick={() => show("confirm-delete")} aria-label={`Delete ${project.name}`}>
                Delete
              </Button>
            </div>
          </div>
        )}

        {mode === "confirm-delete" && (
          <div role="alertdialog" aria-labelledby={`delete-${project.id}`} className="flex flex-col gap-3 border-t border-line pt-3">
            <p id={`delete-${project.id}`} className="text-sm">
              Delete <strong className="break-words">“{project.name}”</strong>? Its knowledge, widget settings and
              conversations are deleted too. This can’t be undone.
            </p>
            <div className="flex gap-2">
              <Button onClick={confirmDelete} disabled={busy} className="bg-danger! text-bg!">
                {busy ? "Deleting…" : "Delete project"}
              </Button>
              <Button variant="ghost" onClick={() => show("view")} disabled={busy}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        {mode !== "rename" && error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </Card>
    </li>
  );
}

/** The owner's projects with create, rename and delete. Starts from the server's list. */
export function ProjectsManager({
  plan,
  initialProjects,
  now,
}: {
  /** Read on the server (getCurrentAccount). */
  plan: Plan;
  initialProjects: Project[];
  /** The server's render time (ISO), for this month's usage. */
  now: string;
}) {
  const [projects, setProjects] = useState(initialProjects);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <CreateProjectForm plan={plan} onCreated={(project) => setProjects((list) => [...list, project])} />
      {projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="A project holds one website’s knowledge, widget and conversations. Create your first one above."
        />
      ) : (
        <ul className="flex min-w-0 flex-col gap-3" aria-label="Your projects">
          {projects.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              plan={plan}
              now={now}
              onRenamed={(renamed) => setProjects((list) => list.map((p) => (p.id === renamed.id ? renamed : p)))}
              onDeleted={(id) => setProjects((list) => list.filter((p) => p.id !== id))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
