import type { ReactNode } from "react";
import { Card } from "./Card";

export type ErrorStateProps = {
  title?: string;
  description?: string;
  action?: ReactNode;
};

export function ErrorState({ title = "Something went wrong", description, action }: ErrorStateProps) {
  return (
    <Card role="alert" className="flex flex-col items-center gap-3 border-danger! text-center">
      <h2 className="text-lg font-semibold text-danger">{title}</h2>
      {description && <p className="text-sm text-muted">{description}</p>}
      {action}
    </Card>
  );
}
