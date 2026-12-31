import { cn } from "../ui/cn";

export type ChatMessage = { id: string; from: "visitor" | "bot"; text: string };

/**
 * Visitor messages and bot replies are untrusted. They are rendered as React text
 * children only, never as HTML (§9 XSS).
 */
export function MessageList({ messages, typing }: { messages: ChatMessage[]; typing: boolean }) {
  return (
    <ol aria-live="polite" aria-label="Messages" className="flex flex-col gap-3">
      {messages.map((m) => (
        <li
          key={m.id}
          className={cn(
            "max-w-[85%] rounded-card px-4 py-2.5 text-sm break-words whitespace-pre-wrap",
            m.from === "visitor"
              ? "ml-auto rounded-br-sm bg-fg text-bg"
              : "mr-auto rounded-bl-sm border border-line bg-glass",
          )}
        >
          <span className="sr-only">{m.from === "visitor" ? "You: " : "Reply: "}</span>
          {m.text}
        </li>
      ))}
      {typing && (
        <li role="status" className="mr-auto rounded-card rounded-bl-sm border border-line bg-glass px-4 py-3">
          <span className="sr-only">Typing…</span>
          <span aria-hidden="true" className="flex gap-1">
            <span className="size-1.5 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
            <span className="size-1.5 animate-pulse rounded-full bg-muted [animation-delay:150ms] motion-reduce:animate-none" />
            <span className="size-1.5 animate-pulse rounded-full bg-muted [animation-delay:300ms] motion-reduce:animate-none" />
          </span>
        </li>
      )}
    </ol>
  );
}
