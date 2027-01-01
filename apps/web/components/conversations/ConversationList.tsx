"use client";

import type { ConversationSummary, ListConversationsResponse } from "@repo/shared";
import Link from "next/link";
import { useState } from "react";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";
import { installPath } from "../projects/format";
import { conversationsApiPath, messageCountLabel, threadPath } from "./format";
import { LocalTime } from "./LocalTime";

type Busy = "refresh" | "more" | null;

/** The next step of the core flow (§2): chats appear once the widget is on a site. */
export const EMPTY_CONVERSATIONS_TEXT =
  "When a visitor chats with your widget, the conversation shows up here. Install the widget on your site to get the first one.";

async function fetchPage(projectId: string, cursor?: string): Promise<ListConversationsResponse> {
  const res = await fetch(conversationsApiPath(projectId, cursor), { cache: "no-store" });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return (await res.json()) as ListConversationsResponse;
}

/**
 * The project's conversations, newest first. The first page comes from the server;
 * "Load more" follows nextCursor; Refresh reloads from the first page (no realtime, §6.7).
 * Previews are rendered as text, never HTML.
 */
export function ConversationList({ projectId, initial }: { projectId: string; initial: ListConversationsResponse }) {
  const [conversations, setConversations] = useState<ConversationSummary[]>(initial.conversations);
  const [nextCursor, setNextCursor] = useState(initial.nextCursor);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(kind: "refresh" | "more") {
    setBusy(kind);
    setError(null);
    try {
      const page = await fetchPage(projectId, kind === "more" ? (nextCursor ?? undefined) : undefined);
      setConversations((current) => (kind === "more" ? [...current, ...page.conversations] : page.conversations));
      setNextCursor(page.nextCursor);
    } catch {
      setError(kind === "more" ? "We couldn’t load more conversations. Try again." : "We couldn’t refresh the list. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted" aria-live="polite">
          {conversations.length === 0 ? "" : `Showing ${conversations.length}${nextCursor ? "+" : ""}`}
        </p>
        <Button variant="secondary" onClick={() => load("refresh")} disabled={busy !== null}>
          {busy === "refresh" ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {conversations.length === 0 ? (
        <EmptyState
          title="No conversations yet"
          description={EMPTY_CONVERSATIONS_TEXT}
          action={<Button href={installPath(projectId)}>Install the widget</Button>}
        />
      ) : (
        // p-0! beats the Card's p-6: cn only joins classes, so the later CSS rule would win.
        <Card className="p-0!">
          <ul className="divide-y divide-line">
            {conversations.map((c) => (
              <li key={c.id}>
                <Link
                  href={threadPath(projectId, c.id)}
                  className="flex min-w-0 flex-col gap-1 px-4 py-3 hover:bg-hover focus-visible:bg-hover sm:px-6"
                >
                  {/* data-ph-mask: PostHog session replay masks visitor text inside it (second layer; the route isn't recorded at all). */}
                  <span data-ph-mask="" className="truncate font-medium">
                    {c.firstMessagePreview || <span className="text-muted">No visitor message</span>}
                  </span>
                  <span className="flex flex-wrap gap-x-3 text-sm text-muted">
                    <span>{messageCountLabel(c.messageCount)}</span>
                    <LocalTime iso={c.createdAt} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {nextCursor && (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => load("more")} disabled={busy !== null}>
            {busy === "more" ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}
