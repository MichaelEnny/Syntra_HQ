"use client";

import {
  MAX_WIDGET_HEADER_CHARS,
  MAX_WIDGET_LABEL_CHARS,
  WIDGET_ANIMATIONS,
  WIDGET_POSITIONS,
  applyPlanToConfig,
  type Plan,
  type UpdateConfigRequest,
  type WidgetConfig,
} from "@repo/shared";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Input } from "../ui/Input";
import { cn } from "../ui/cn";
import { saveConfig } from "./api";
import { animationLabel, isHexColor, positionLabel } from "./preview";
import { WidgetPreview } from "./WidgetPreview";

/** The Billing page, where an owner upgrades. A test checks it's in the dashboard nav. */
export const BILLING_PATH = "/dashboard/billing";

export const SAVED_MESSAGE = "Saved. Changes reach your site within about a minute.";

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; text: string };

/** The fields that differ from what's stored, trimmed. Empty when nothing changed. */
export function changedFields(stored: WidgetConfig, values: WidgetConfig): UpdateConfigRequest {
  const next: WidgetConfig = { ...values, label: values.label.trim(), headerText: values.headerText.trim() };
  const changes: Partial<WidgetConfig> = {};
  for (const key of Object.keys(next) as (keyof WidgetConfig)[]) {
    if (next[key] !== stored[key]) (changes as Record<string, unknown>)[key] = next[key];
  }
  return changes as UpdateConfigRequest;
}

/** The reason the form can't be saved, or null. */
export function formError(values: WidgetConfig): string | null {
  if (!isHexColor(values.buttonColor)) return "Enter the button color as #rrggbb.";
  if (!values.label.trim()) return "Enter a button label.";
  if (!values.headerText.trim()) return "Enter the header text.";
  return null;
}

function UpgradePrompt() {
  return (
    <Card data-testid="upgrade-prompt" className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-semibold">Customizing the widget is a Pro feature</p>
        <p className="text-sm text-muted">Upgrade to change its color, position, text and animation, and hide the badge.</p>
      </div>
      <Button href={BILLING_PATH} className="shrink-0">
        Upgrade on Billing
      </Button>
    </Card>
  );
}

function Choices<T extends string>({
  legend,
  name,
  options,
  value,
  label,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly T[];
  value: T;
  label: (option: T) => string;
  onChange: (option: T) => void;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => (
          <label
            key={option}
            className={cn(
              "flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-control border px-3 py-2 text-sm",
              option === value ? "border-fg" : "border-field",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={option === value}
              onChange={() => onChange(option)}
              className="accent-current"
            />
            <span className="truncate">{label(option)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Field({ children }: { children: ReactNode }) {
  return <div className="min-w-0">{children}</div>;
}

export function CustomizeForm({
  projectId,
  plan,
  config,
}: {
  projectId: string;
  plan: Plan;
  config: WidgetConfig;
}) {
  const [stored, setStored] = useState(config);
  const [values, setValues] = useState(config);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // Free, or the server said so (402): locked, with the upgrade prompt.
  const [needsUpgrade, setNeedsUpgrade] = useState(plan !== "pro");
  const colorId = useId();

  const set = <K extends keyof WidgetConfig>(key: K, value: WidgetConfig[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (status.kind !== "saving") setStatus({ kind: "idle" });
  };

  const invalid = formError(values);
  const changes = changedFields(stored, values);
  const dirty = Object.keys(changes).length > 0;
  const locked = needsUpgrade;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (locked || invalid || !dirty || status.kind === "saving") return;
    setStatus({ kind: "saving" });
    const result = await saveConfig(projectId, changes);
    if (result.ok) {
      setStored(result.data);
      setValues(result.data);
      setStatus({ kind: "saved" });
    } else if (result.code === "plan_required") {
      setNeedsUpgrade(true);
      setStatus({ kind: "idle" });
    } else {
      setStatus({ kind: "error", text: result.message });
    }
  }

  // What visitors will see: Free always shows the badge.
  const previewConfig = applyPlanToConfig(needsUpgrade ? "free" : plan, {
    ...values,
    buttonColor: isHexColor(values.buttonColor) ? values.buttonColor : stored.buttonColor,
  });

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {locked && <UpgradePrompt />}
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <Card className="min-w-0 p-5 sm:p-6">
          <form onSubmit={onSubmit} className="flex min-w-0 flex-col gap-5" aria-label="Widget settings">
            <fieldset disabled={locked} className="flex min-w-0 flex-col gap-5 disabled:opacity-60">
              <Field>
                <label htmlFor={colorId} className="mb-1.5 block text-sm font-medium">
                  Button color
                </label>
                <div className="flex min-w-0 items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pick the button color"
                    value={isHexColor(values.buttonColor) ? values.buttonColor : stored.buttonColor}
                    onChange={(e) => set("buttonColor", e.target.value)}
                    className="h-11 w-12 shrink-0 cursor-pointer rounded-control border border-field bg-glass p-1"
                  />
                  <input
                    id={colorId}
                    type="text"
                    inputMode="text"
                    spellCheck={false}
                    maxLength={7}
                    value={values.buttonColor}
                    onChange={(e) => set("buttonColor", e.target.value.trim())}
                    aria-invalid={!isHexColor(values.buttonColor) || undefined}
                    className={cn(
                      "min-h-11 w-full min-w-0 rounded-control border bg-glass px-3 py-2 font-mono text-base text-fg",
                      isHexColor(values.buttonColor) ? "border-field" : "border-danger",
                    )}
                  />
                </div>
              </Field>

              <Choices
                legend="Position"
                name="position"
                options={WIDGET_POSITIONS}
                value={values.position}
                label={positionLabel}
                onChange={(v) => set("position", v)}
              />

              <Field>
                <Input
                  label={`Button label (up to ${MAX_WIDGET_LABEL_CHARS} characters)`}
                  value={values.label}
                  maxLength={MAX_WIDGET_LABEL_CHARS}
                  onChange={(e) => set("label", e.target.value)}
                  error={values.label.trim() ? undefined : "Enter a button label."}
                />
              </Field>

              <Choices
                legend="Opening animation"
                name="animation"
                options={WIDGET_ANIMATIONS}
                value={values.animation}
                label={animationLabel}
                onChange={(v) => set("animation", v)}
              />

              <Field>
                <Input
                  label={`Header text (up to ${MAX_WIDGET_HEADER_CHARS} characters)`}
                  value={values.headerText}
                  maxLength={MAX_WIDGET_HEADER_CHARS}
                  onChange={(e) => set("headerText", e.target.value)}
                  error={values.headerText.trim() ? undefined : "Enter the header text."}
                />
              </Field>

              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={locked ? true : values.showBadge}
                  onChange={(e) => set("showBadge", e.target.checked)}
                  className="size-4 accent-current"
                />
                <span>Show the “Powered by” badge{locked ? " (always on for Free)" : ""}</span>
              </label>
            </fieldset>

            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <Button type="submit" disabled={locked || !!invalid || !dirty || status.kind === "saving"}>
                {status.kind === "saving" ? "Saving…" : "Save"}
              </Button>
              <p role="status" aria-live="polite" className="min-w-0 text-sm">
                {status.kind === "saved" && SAVED_MESSAGE}
                {status.kind === "error" && <span className="text-danger">{status.text}</span>}
              </p>
            </div>
          </form>
        </Card>

        <section aria-label="Live preview" className="flex min-w-0 flex-col gap-3">
          <h2 className="text-sm font-medium">Live preview</h2>
          <WidgetPreview config={previewConfig} />
        </section>
      </div>
    </div>
  );
}
