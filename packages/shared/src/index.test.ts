import { expect, test } from "vitest";
import {
  API_ERROR_STATUS,
  APP_NAME,
  CHAT_RATE_LIMIT_PER_MINUTE,
  DEFAULT_WIDGET_CONFIG,
  MAX_KNOWLEDGE_FILE_BYTES,
  MAX_MESSAGE_CHARS,
  PLAN_LIMITS,
  PRO_PRICE_USD_PER_MONTH,
  applyPlanToConfig,
  widgetConfigSchema,
} from "./index";

test("APP_NAME is the product name", () => {
  expect(APP_NAME).toBe("Askwell");
});

test("PLAN_LIMITS matches project.md §5", () => {
  expect(PLAN_LIMITS).toEqual({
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
      messagesPerMonth: 2000,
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
  });
});

test("fixed limits and price", () => {
  expect(PRO_PRICE_USD_PER_MONTH).toBe(19);
  expect(MAX_KNOWLEDGE_FILE_BYTES).toBe(10_485_760);
  expect(MAX_MESSAGE_CHARS).toBe(1000);
  expect(CHAT_RATE_LIMIT_PER_MINUTE).toBe(20);
});

test("the default widget config is valid and fits the Free limits", () => {
  expect(DEFAULT_WIDGET_CONFIG).toEqual({
    buttonColor: "#000000",
    position: "bottom-right",
    label: "Chat with us",
    animation: "fade",
    headerText: "Chat with us",
    showBadge: false,
  });
  expect(widgetConfigSchema.parse(DEFAULT_WIDGET_CONFIG)).toEqual(DEFAULT_WIDGET_CONFIG);
  const { positions, animations } = PLAN_LIMITS.free.customize;
  expect(positions).toContain(DEFAULT_WIDGET_CONFIG.position);
  expect(animations).toContain(DEFAULT_WIDGET_CONFIG.animation);
});

test("each error code has its HTTP status", () => {
  expect(API_ERROR_STATUS).toEqual({
    invalid_input: 400,
    message_blocked: 400,
    unauthorized: 401,
    plan_required: 402,
    plan_limit_reached: 402,
    not_found: 404,
    rate_limited: 429,
    quota_reached: 429,
    internal_error: 500,
  });
});

const customized = {
  buttonColor: "#ff0000",
  position: "top-left",
  label: "Ask us",
  animation: "scale",
  headerText: "Help",
  showBadge: false,
} as const;

test("Free gets the defaults with the badge shown, whatever is stored", () => {
  const expected = { ...DEFAULT_WIDGET_CONFIG, showBadge: true };
  expect(applyPlanToConfig("free", customized)).toEqual(expected);
  expect(applyPlanToConfig("free", { ...customized, showBadge: true })).toEqual(expected);
  expect(applyPlanToConfig("free", DEFAULT_WIDGET_CONFIG)).toEqual(expected);
});

test("Pro gets the stored config, with the badge hidden until switched on", () => {
  expect(applyPlanToConfig("pro", customized)).toEqual(customized);
  expect(applyPlanToConfig("pro", DEFAULT_WIDGET_CONFIG).showBadge).toBe(false);
  expect(applyPlanToConfig("pro", { ...customized, showBadge: true }).showBadge).toBe(true);
});
