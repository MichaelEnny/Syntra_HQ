import { LoadingState } from "../../components/ui/LoadingState";

export default function EmbedLoading() {
  return (
    <div data-theme="light" className="flex h-dvh items-center justify-center p-6">
      <LoadingState label="Loading chat…" />
    </div>
  );
}
