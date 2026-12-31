import { LoadingState } from "../../../../../components/ui/LoadingState";

export default function KnowledgeLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4">
      <LoadingState label="Loading the knowledge…" />
    </div>
  );
}
