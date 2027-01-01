import type { ReactNode } from "react";
import { Card } from "./Card";

export type ErrorStateProps = {
  title?: string;
  description?: string;
  action?: ReactNode;
  /** 1 when the state is the whole page (error.tsx), so the page still has its h1. */
  headingLevel?: 1 | 2;
};

export function ErrorState({ title = "Something went wrong", description, action, headingLevel = 2 }: ErrorStateProps) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <Card role="alert" className="flex flex-col items-center gap-3 border-danger! text-center">
      <Heading className="text-lg font-semibold text-danger">{title}</Heading>
      {description && <p className="text-sm text-muted">{description}</p>}
      {action}
    </Card>
  );
}
