import type { ComponentProps } from "react";
import { cn } from "./cn";

/** The glass panel. */
export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      {...props}
      className={cn(
        "rounded-card border border-line bg-glass p-6 shadow-glass backdrop-blur-glass",
        className,
      )}
    />
  );
}
