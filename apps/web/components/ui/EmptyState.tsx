import type { ReactNode } from "react";
import { Card } from "./Card";

export type EmptyStateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  /** 1 when the state is the whole page (not-found), so the page still has its h1. */
  headingLevel?: 1 | 2;
};

export function EmptyState({ title, description, action, headingLevel = 2 }: EmptyStateProps) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <Card className="flex flex-col items-center gap-3 text-center">
      <Heading className="text-lg font-semibold">{title}</Heading>
      {description && <p className="text-sm text-muted">{description}</p>}
      {action}
    </Card>
  );
}
