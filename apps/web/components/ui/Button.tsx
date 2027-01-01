import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "./cn";

const variants = {
  primary: "bg-fg text-bg hover:opacity-85",
  secondary: "border border-field bg-glass text-fg backdrop-blur-glass hover:bg-hover",
  ghost: "text-fg hover:bg-hover",
};

type Variant = keyof typeof variants;

/** With `href` it renders a link, without it a button. */
export type ButtonProps = { variant?: Variant } & (
  | ComponentProps<typeof Link>
  | (ComponentProps<"button"> & { href?: undefined })
);

export function Button({ variant = "primary", className, ...props }: ButtonProps) {
  const classes = cn(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 py-2 text-sm font-medium transition",
    "disabled:pointer-events-none disabled:opacity-50",
    variants[variant],
    className,
  );

  if (props.href !== undefined) return <Link {...props} className={classes} />;
  return <button {...props} type={props.type ?? "button"} className={classes} />;
}
