import {
  DEFAULT_WIDGET_CONFIG,
  type WidgetAnimation,
  type WidgetConfig,
  type WidgetPosition,
} from "./domain";

export const PLANS = ["free", "pro"] as const;
export type Plan = (typeof PLANS)[number];

export const PRO_PRICE_USD_PER_MONTH = 19;

export interface PlanLimits {
  readonly projects: number;
  /** Per project. */
  readonly messagesPerMonth: number;
  /** Per project. Files and pasted texts count toward the same limit. */
  readonly knowledgeSources: number;
  /** What the owner may change. `applyPlanToConfig` gives the config that applies. */
  readonly customize: {
    readonly buttonColor: boolean;
    readonly positions: readonly WidgetPosition[];
    readonly label: boolean;
    readonly animations: readonly WidgetAnimation[];
    readonly headerText: boolean;
    readonly hideBadge: boolean;
  };
}

/** The only place plan limits live. The server applies them; clients only display them. */
export const PLAN_LIMITS: Readonly<Record<Plan, PlanLimits>> = {
  free: {
    projects: 1,
    messagesPerMonth: 100,
    knowledgeSources: 3,
    customize: {
      buttonColor: false,
      positions: ["bottom-right"],
      label: false,
      animations: ["fade"],
      headerText: false,
      hideBadge: false,
    },
  },
  pro: {
    projects: 5,
    messagesPerMonth: 2_000,
    knowledgeSources: 25,
    customize: {
      buttonColor: true,
      positions: ["bottom-right", "bottom-left", "top-right", "top-left"],
      label: true,
      animations: ["fade", "slide", "scale"],
      headerText: true,
      hideBadge: true,
    },
  },
};

/**
 * The config a widget really uses. Free gets the defaults and always shows the
 * badge, whatever is stored. Pro gets the stored config.
 */
export function applyPlanToConfig(
  plan: Plan,
  stored: Readonly<WidgetConfig>,
): WidgetConfig {
  return plan === "pro"
    ? { ...stored }
    : { ...DEFAULT_WIDGET_CONFIG, showBadge: true };
}
