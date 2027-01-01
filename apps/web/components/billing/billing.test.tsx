// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CLERK_THEME_TOKENS } from "../../lib/theme/clerk";

const refresh = vi.fn();
const pricingProps = vi.fn();
const detailsProps = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@clerk/nextjs", () => ({
  PricingTable: (props: Record<string, unknown>) => {
    pricingProps(props);
    return <div data-testid="clerk-pricing" />;
  },
  Show: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@clerk/nextjs/experimental", () => ({
  SubscriptionDetailsButton: ({ children, ...props }: { children: ReactNode }) => {
    detailsProps(props);
    return <>{children}</>;
  },
}));

const { ThemeProvider } = await import("../dashboard/ThemeProvider");
const { ThemedPricingTable } = await import("./ThemedPricingTable");
const { ManageSubscriptionButton } = await import("./ManageSubscriptionButton");
const { UpgradeWatcher, UPGRADE_POLL_MS, UPGRADE_POLL_TRIES } = await import("./UpgradeWatcher");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const render = (node: ReactNode, theme: "light" | "dark" = "dark") =>
  act(() => root.render(<ThemeProvider initial={theme}>{node}</ThemeProvider>));

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  refresh.mockReset();
  pricingProps.mockReset();
  detailsProps.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("ThemedPricingTable", () => {
  test.each(["light", "dark"] as const)("uses the %s theme for the table and the checkout", (theme) => {
    render(<ThemedPricingTable returnUrl="/dashboard/billing?upgraded=1" />, theme);
    const props = pricingProps.mock.calls.at(-1)![0];
    expect(props.for).toBe("user");
    expect(props.newSubscriptionRedirectUrl).toBe("/dashboard/billing?upgraded=1");
    expect(props.appearance.variables.colorBackground).toBe(CLERK_THEME_TOKENS[theme].bg);
    expect(props.checkoutProps.appearance.variables.colorBackground).toBe(CLERK_THEME_TOKENS[theme].bg);
  });
});

describe("ManageSubscriptionButton", () => {
  test("a Manage subscription button that opens Clerk's drawer, themed, refreshing after a cancel", () => {
    render(<ManageSubscriptionButton />, "light");
    const button = container.querySelector("button");
    expect(button?.textContent).toBe("Manage subscription");
    const props = detailsProps.mock.calls.at(-1)![0];
    expect(props.for).toBe("user");
    expect(props.subscriptionDetailsProps.appearance.variables.colorBackground).toBe(CLERK_THEME_TOKENS.light.bg);
    props.onSubscriptionCancel();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("UpgradeWatcher", () => {
  test("re-reads the server data every 2 s, then stops and offers a link", () => {
    vi.useFakeTimers();
    render(<UpgradeWatcher plansHref="/dashboard/billing" />);
    expect(container.textContent).toContain("Confirming your upgrade");

    for (let i = 0; i < UPGRADE_POLL_TRIES; i++) act(() => vi.advanceTimersByTime(UPGRADE_POLL_MS));
    expect(refresh).toHaveBeenCalledTimes(UPGRADE_POLL_TRIES);

    act(() => vi.advanceTimersByTime(UPGRADE_POLL_MS * 5));
    expect(refresh).toHaveBeenCalledTimes(UPGRADE_POLL_TRIES);
    expect(container.textContent).toContain("haven't seen your upgrade yet");
    expect(container.querySelector('a[href="/dashboard/billing"]')?.textContent).toBe("Check again");
  });
});
