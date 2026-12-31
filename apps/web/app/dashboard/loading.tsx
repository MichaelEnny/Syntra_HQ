import { LoadingState } from "../../components/ui/LoadingState";

export default function DashboardLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4">
      <LoadingState label="Loading your dashboard…" />
    </div>
  );
}
