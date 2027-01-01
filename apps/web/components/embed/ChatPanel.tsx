"use client";

import { APP_NAME, MAX_MESSAGE_CHARS, type WidgetConfig } from "@repo/shared";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createHostLink } from "../../lib/embed/hostLink";
import { sendChat } from "../../lib/embed/chat";
import { browserStorage, getVisitorId } from "../../lib/embed/visitorId";
import { cn } from "../ui/cn";
import { MessageList, type ChatMessage } from "./MessageList";
import { PANEL_FRAME_CLASSES } from "./panelLayout";

let nextId = 0;
const newMessageId = () => `m${++nextId}`;

export function ChatPanel({ config, publicKey }: { config: WidgetConfig; publicKey: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  const link = useMemo(
    () => createHostLink(typeof window !== "undefined" && window.parent !== window ? window.parent : null),
    [],
  );

  // Visitor ID: read once in the browser, sent with each chat message.
  const visitorIdRef = useRef<string | null>(null);
  useEffect(() => {
    visitorIdRef.current = getVisitorId(browserStorage());
  }, []);

  // Messages from the host page: only `init` from window.parent is accepted.
  useEffect(() => {
    const panel = panelRef.current;
    const postHeight = () => {
      if (panel) link.send({ type: "resize", height: Math.max(1, Math.round(panel.getBoundingClientRect().height)) });
    };
    const onMessage = (event: MessageEvent) => {
      if (link.receive(event)) postHeight();
    };
    window.addEventListener("message", onMessage);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(postHeight) : null;
    if (panel) observer?.observe(panel);
    return () => {
      window.removeEventListener("message", onMessage);
      observer?.disconnect();
    };
  }, [link]);

  // Unread: replies that arrive while the panel isn't visible.
  useEffect(() => {
    link.send({ type: "unread", count: unread });
  }, [link, unread]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") setUnread(0);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ block: "end" });
  }, [messages, typing]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim().slice(0, MAX_MESSAGE_CHARS);
    if (!text || typing) return;
    setDraft("");
    setError(null);
    const visitorMessage: ChatMessage = { id: newMessageId(), from: "visitor", text };
    setMessages((m) => [...m, visitorMessage]);
    setTyping(true);
    const visitorId = visitorIdRef.current ?? getVisitorId(browserStorage());
    visitorIdRef.current = visitorId;
    const outcome = await sendChat({ publicKey, visitorId, message: text });
    setTyping(false);
    if (outcome.ok) {
      setMessages((m) => [...m, { id: newMessageId(), from: "bot", text: outcome.reply }]);
      if (document.visibilityState === "hidden") setUnread((n) => n + 1);
    } else {
      // Not sent: take the bubble back and return the text to the input, so the visitor can retry.
      setMessages((m) => m.filter((message) => message.id !== visitorMessage.id));
      setDraft((current) => current || text);
      setError(outcome.error);
    }
  }

  return (
    <div
      ref={panelRef}
      className={cn("flex h-dvh flex-col overflow-hidden bg-bg text-fg", PANEL_FRAME_CLASSES)}
    >
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
        <h1 className="truncate font-semibold">{config.headerText}</h1>
        <button
          type="button"
          onClick={() => link.send({ type: "close" })}
          aria-label="Close chat"
          className="flex size-11 shrink-0 items-center justify-center rounded-control text-muted hover:bg-hover hover:text-fg"
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 && !typing ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
            <p className="font-medium">Ask a question</p>
            <p className="text-sm text-muted">Answers come from this site’s own info.</p>
          </div>
        ) : (
          <MessageList messages={messages} typing={typing} />
        )}
        <div ref={listEndRef} />
      </div>

      {error && (
        <p role="alert" className="px-4 pb-2 text-sm text-danger">
          {error}
        </p>
      )}

      <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
        <label htmlFor="embed-message" className="sr-only">
          Your message
        </label>
        <textarea
          id="embed-message"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          maxLength={MAX_MESSAGE_CHARS}
          rows={1}
          placeholder="Type your question…"
          className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-control border border-field bg-glass px-3 py-2 text-base text-fg placeholder:text-muted"
        />
        <button
          type="submit"
          disabled={!draft.trim() || typing}
          className="min-h-11 shrink-0 rounded-control bg-fg px-4 text-sm font-medium text-bg hover:opacity-85 disabled:pointer-events-none disabled:opacity-50"
        >
          Send
        </button>
      </form>

      {config.showBadge && (
        <p className="pb-2 text-center text-xs text-muted">Powered by {APP_NAME}</p>
      )}
    </div>
  );
}
