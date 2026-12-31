import { Card } from "./Card";

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <Card role="status" className="flex flex-col items-center gap-3 text-center">
      <span
        aria-hidden="true"
        className="size-6 animate-spin rounded-full border-2 border-line border-t-fg motion-reduce:animate-none"
      />
      <p className="text-sm text-muted">{label}</p>
    </Card>
  );
}
