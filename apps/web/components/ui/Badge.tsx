import type { ComponentProps } from "react";
import { cn } from "./cn";

const variants = {
  outline: "border-field text-fg",
  solid: "border-fg bg-fg text-bg",
};

export type BadgeProps = ComponentProps<"span"> & { variant?: keyof typeof variants };

export function Badge({ variant = "outline", className, ...props }: BadgeProps) {
  return (
    <span
      {...props}
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        variants[variant],
        className,
      )}
    />
  );
}
