"use client";

import {
  MAX_KNOWLEDGE_TEXT_CHARS,
  MAX_KNOWLEDGE_TITLE_CHARS,
  type KnowledgeSource,
  type Plan,
} from "@repo/shared";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { formatCreated } from "../projects/format";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";
import { Input } from "../ui/Input";
import * as api from "./api";
import { ACCEPT, checkFile } from "./files";
import { TYPE_LABELS, displayStatus, isInProgress, sourceLimitMessage } from "./sources";

/** How often the list refreshes while a source is processing. */
export const REFRESH_MS = 3000;

type Notice = { kind: "limit" | "error" | "done"; text: string } | null;

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) return null;
  if (notice.kind === "error") {
    return (
      <p role="alert" className="text-sm text-danger">
        {notice.text}
      </p>
    );
  }
  return (
    <p role="status" className="text-sm">
      {notice.text}
    </p>
  );
}

function PasteForm({ projectId, plan, onAdded }: { projectId: string; plan: Plan; onAdded: () => void }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !text.trim()) return setNotice({ kind: "error", text: "Add a title and some text." });
    setBusy(true);
    setNotice(null);
    const result = await api.addText(projectId, title.trim(), text.trim());
    setBusy(false);
    if (result.ok) {
      setTitle("");
      setText("");
      setNotice({ kind: "done", text: "Added. It’s processing now." });
      onAdded();
    } else if (result.code === "plan_limit_reached") {
      setNotice({ kind: "limit", text: `${sourceLimitMessage(plan)} Delete one to add another.` });
    } else {
      setNotice({ kind: "error", text: result.message });
    }
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <h2 className="text-base font-semibold">Paste text</h2>
        <Input
          label="Title"
          value={title}
          maxLength={MAX_KNOWLEDGE_TITLE_CHARS}
          placeholder="Returns policy"
          onChange={(event) => setTitle(event.target.value)}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="knowledge-text" className="text-sm font-medium">
            Text
          </label>
          <textarea
            id="knowledge-text"
            value={text}
            rows={6}
            maxLength={MAX_KNOWLEDGE_TEXT_CHARS}
            onChange={(event) => setText(event.target.value)}
            className="w-full min-w-0 rounded-control border border-field bg-glass px-3 py-2 text-base text-fg"
          />
        </div>
        <div>
          <Button type="submit" disabled={busy}>
            {busy ? "Adding…" : "Add text"}
          </Button>
        </div>
        <NoticeLine notice={notice} />
      </form>
    </Card>
  );
}

type UploadStep = { label: string; progress?: number } | null;

function UploadForm({ projectId, plan, onAdded }: { projectId: string; plan: Plan; onAdded: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<UploadStep>(null);
  const [notice, setNotice] = useState<Notice>(null);

  async function upload(file: File) {
    setNotice(null);
    const check = checkFile(file);
    if (!check.ok) return setNotice({ kind: "error", text: check.message });

    setStep({ label: "Preparing…" });
    const reserved = await api.createUploadUrl(projectId, file.name, file.size);
    if (!reserved.ok) {
      setStep(null);
      if (reserved.code === "plan_limit_reached") {
        return setNotice({ kind: "limit", text: `${sourceLimitMessage(plan)} Delete one to add another.` });
      }
      return setNotice({ kind: "error", text: reserved.message });
    }

    const { source, uploadUrl } = reserved.data;
    setStep({ label: "Uploading…", progress: 0 });
    const sent = await api.putFile(uploadUrl, file, check.contentType, (progress) =>
      setStep({ label: "Uploading…", progress }),
    );
    if (!sent) {
      // Give the reserved slot back rather than leave it counting for 2 hours.
      await api.deleteSource(source.id);
      setStep(null);
      onAdded();
      return setNotice({ kind: "error", text: "The upload didn’t finish. Check your connection and try again." });
    }

    setStep({ label: "Checking the file…" });
    const finalized = await api.finalizeUpload(projectId, source.id);
    setStep(null);
    onAdded();
    if (!finalized.ok) return setNotice({ kind: "error", text: finalized.message });
    setNotice({ kind: "done", text: "Uploaded. It’s processing now." });
  }

  function picked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset, so picking the same file again still fires a change.
    event.target.value = "";
    if (file) void upload(file);
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">Upload a file</h2>
      <p className="text-sm text-muted">PDF, Markdown or text, up to 10 MB.</p>
      <input
        ref={inputRef}
        id="knowledge-file"
        type="file"
        accept={ACCEPT}
        onChange={picked}
        className="sr-only"
        // The button below opens it, so keyboard focus skips this invisible input.
        tabIndex={-1}
        aria-label="Choose a file to upload"
        disabled={step !== null}
      />
      <div>
        <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={step !== null}>
          {step ? step.label : "Choose a file"}
        </Button>
      </div>
      {step?.progress !== undefined && (
        <progress
          value={Math.round(step.progress * 100)}
          max={100}
          aria-label="Upload progress"
          className="h-2 w-full accent-fg"
        />
      )}
      <NoticeLine notice={notice} />
    </Card>
  );
}

function SourceRow({ source, onDeleted }: { source: KnowledgeSource; onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const status = displayStatus(source);

  async function remove() {
    setBusy(true);
    setError(undefined);
    const result = await api.deleteSource(source.id);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setConfirming(false);
    onDeleted();
  }

  return (
    <li>
      <Card className="flex min-w-0 flex-col gap-3 p-4!">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {/* Titles are owner input: rendered as text. */}
            <h3 className="truncate text-sm font-semibold">{source.title}</h3>
            <p className="text-xs text-muted">
              {TYPE_LABELS[source.type]} · Added {formatCreated(source.createdAt)}
            </p>
            {status.hint && <p className="text-xs text-danger">{status.hint}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={status.tone === "ready" ? "solid" : "outline"} className={status.tone === "failed" ? "border-danger! text-danger" : ""}>
              {status.label}
            </Badge>
            <Button variant="ghost" onClick={() => setConfirming(true)} aria-label={`Delete ${source.title}`}>
              Delete
            </Button>
          </div>
        </div>
        {confirming && (
          <div role="alertdialog" aria-labelledby={`delete-${source.id}`} className="flex flex-col gap-3 border-t border-line pt-3">
            <p id={`delete-${source.id}`} className="text-sm">
              Delete <strong className="break-words">“{source.title}”</strong>? The chat stops using it, and its
              file is deleted. This can’t be undone.
            </p>
            <div className="flex gap-2">
              <Button onClick={remove} disabled={busy} className="bg-danger! text-bg!">
                {busy ? "Deleting…" : "Delete source"}
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </Card>
    </li>
  );
}

/**
 * A project's knowledge: the sources list, the paste form and the upload. The list
 * comes from the server page; after a change, and every few seconds while any
 * source is processing, the page is refreshed so the list shows the real status.
 */
export function KnowledgeManager({
  projectId,
  plan,
  sources,
}: {
  projectId: string;
  plan: Plan;
  sources: KnowledgeSource[];
}) {
  const router = useRouter();
  const refresh = () => router.refresh();
  const working = sources.some((source) => isInProgress(source));

  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [working, router]);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section aria-labelledby="sources-heading" className="flex min-w-0 flex-col gap-3">
        <h2 id="sources-heading" className="text-lg font-semibold">
          Sources
        </h2>
        {sources.length === 0 ? (
          <EmptyState
            title="No knowledge yet"
            description="Paste text or upload a file below. The chat answers only from what you add here."
          />
        ) : (
          <ul className="flex min-w-0 flex-col gap-2" aria-label="Knowledge sources">
            {sources.map((source) => (
              <SourceRow key={source.id} source={source} onDeleted={refresh} />
            ))}
          </ul>
        )}
        {working && (
          <p role="status" className="text-xs text-muted">
            Processing… this list updates by itself.
          </p>
        )}
      </section>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <PasteForm projectId={projectId} plan={plan} onAdded={refresh} />
        <UploadForm projectId={projectId} plan={plan} onAdded={refresh} />
      </div>
    </div>
  );
}
