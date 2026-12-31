import { PLAN_LIMITS, WIDGET_POSITIONS, WIDGET_ANIMATIONS, type Plan } from "@repo/shared";

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const words = (values: readonly string[]) => values.map((v) => v.replace(/-/g, " ")).join(", ");

/** The feature lines for a plan card. Every value comes from `PLAN_LIMITS`. */
export function planFeatures(plan: Plan): string[] {
  const limits = PLAN_LIMITS[plan];
  const c = limits.customize;
  return [
    count(limits.projects, "project", "projects"),
    `${count(limits.messagesPerMonth, "message", "messages")} a month per project`,
    `${count(limits.knowledgeSources, "knowledge source", "knowledge sources")} per project (files or pasted text)`,
    c.buttonColor ? "Any button color" : "Default button color",
    c.positions.length === WIDGET_POSITIONS.length
      ? "Button in any corner"
      : `Button position: ${words(c.positions)}`,
    c.label ? "Custom button label" : "Default button label",
    c.animations.length === WIDGET_ANIMATIONS.length
      ? `Open animation: ${words(c.animations)}`
      : `Open animation: ${words(c.animations)} only`,
    c.headerText ? "Custom header text" : "Default header text",
    c.hideBadge ? "Hide the “Powered by” badge" : "“Powered by” badge shown",
  ];
}
