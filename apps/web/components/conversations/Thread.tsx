import type { Message } from "@repo/shared";
import { cn } from "../ui/cn";
import { LocalTime } from "./LocalTime";

/** The whole conversation, oldest first. Visitor and bot are marked by label, side and style. Text only, never HTML. */
export function Thread({ messages }: { messages: Message[] }) {
  if (messages.length === 0) return <p className="text-sm text-muted">This conversation has no messages.</p>;
  return (
    <ol className="flex min-w-0 flex-col gap-3">
      {messages.map((m) => {
        const visitor = m.role === "visitor";
        return (
          <li key={m.id} data-role={m.role} className={cn("flex min-w-0 flex-col gap-1", visitor ? "items-start" : "items-end")}>
            <span className="text-xs font-medium text-muted">
              {visitor ? "Visitor" : "Bot"} · <LocalTime iso={m.createdAt} />
            </span>
            {/* data-ph-mask: PostHog session replay masks visitor and bot text inside it. */}
            <p
              data-ph-mask=""
              className={cn(
                "max-w-[85%] whitespace-pre-wrap break-words rounded-card px-4 py-2 text-sm [overflow-wrap:anywhere]",
                visitor ? "border border-line bg-glass text-fg" : "bg-fg text-bg",
              )}
            >
              {m.body}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
