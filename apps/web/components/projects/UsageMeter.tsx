import { quotaNote, usageLabel, type Usage } from "../../lib/usage/usage";
import { cn } from "../ui/cn";

/** "N / limit messages this month", a thin bar, and the quota note at or over the limit. No hooks: server or client. */
export function UsageMeter({ usage, className }: { usage: Usage; className?: string }) {
  const note = quotaNote(usage);
  const percent = usage.limit > 0 ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 100;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <p className={cn("text-sm", usage.atLimit ? "font-medium text-danger" : "text-muted")}>{usageLabel(usage)}</p>
      <div aria-hidden="true" className="h-1 w-full max-w-48 overflow-hidden rounded-full bg-line">
        <div className={cn("h-full rounded-full", usage.atLimit ? "bg-danger" : "bg-fg")} style={{ width: `${percent}%` }} />
      </div>
      {note && <p className="text-sm text-danger">{note}</p>}
    </div>
  );
}
