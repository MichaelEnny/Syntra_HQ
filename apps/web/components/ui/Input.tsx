import { useId, type ComponentProps } from "react";
import { cn } from "./cn";

export type InputProps = ComponentProps<"input"> & {
  label: string;
  error?: string;
};

export function Input({ label, error, id, className, ...props }: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const describedBy = cn(props["aria-describedby"], error && errorId);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
      </label>
      <input
        {...props}
        id={inputId}
        aria-invalid={error ? true : props["aria-invalid"]}
        aria-describedby={describedBy || undefined}
        className={cn(
          "min-h-10 w-full min-w-0 rounded-control border bg-glass px-3 py-2 text-base text-fg placeholder:text-muted",
          error ? "border-danger" : "border-field",
          className,
        )}
      />
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
