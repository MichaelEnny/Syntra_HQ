import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getCurrentAccount = vi.fn();
const isBillingReady = vi.fn();

vi.mock("../../../lib/accounts/current", () => ({ getCurrentAccount: () => getCurrentAccount() }));
vi.mock("./billing-status", () => ({ isBillingReady: () => isBillingReady() }));
// Clerk's components need a browser and a Clerk instance; markers stand in for them.
vi.mock("../../../components/billing/ThemedPricingTable", () => ({
  ThemedPricingTable: ({ returnUrl }: { returnUrl: string }) => <div data-testid="pricing-table" data-return={returnUrl} />,
}));
vi.mock("../../../components/billing/ManageSubscriptionButton", () => ({
  ManageSubscriptionButton: () => <button data-testid="manage">Manage subscription</button>,
}));
vi.mock("../../../components/billing/UpgradeWatcher", () => ({
  UpgradeWatcher: () => <div data-testid="upgrade-watcher" />,
}));

const { default: BillingPage } = await import("./page");

const render = async (upgraded?: string) =>
  renderToStaticMarkup(await BillingPage({ searchParams: Promise.resolve(upgraded ? { upgraded } : {}) }));

beforeEach(() => {
  getCurrentAccount.mockReset();
  isBillingReady.mockReset().mockResolvedValue(true);
});

describe("billing page", () => {
  test("Free: Clerk's pricing table, returning to this page after checkout", async () => {
    getCurrentAccount.mockResolvedValue({ plan: "free" });
    const html = await render();
    expect(html).toContain('data-testid="pricing-table"');
    expect(html).toContain('data-return="/dashboard/billing?upgraded=1"');
    expect(html).not.toContain('data-testid="manage"');
    expect(html).toContain(">Free<");
  });

  test("Pro: \"You're on Pro\" and Manage, no pricing table", async () => {
    getCurrentAccount.mockResolvedValue({ plan: "pro" });
    const html = await render();
    expect(html).toContain("You&#x27;re on Pro.");
    expect(html).toContain('data-testid="manage"');
    expect(html).not.toContain('data-testid="pricing-table"');
    expect(isBillingReady).not.toHaveBeenCalled();
  });

  test("the plan comes from the server account, not the URL", async () => {
    getCurrentAccount.mockResolvedValue({ plan: "free" });
    const html = await render("1");
    expect(getCurrentAccount).toHaveBeenCalled();
    // Back from checkout but the webhook hasn't written Pro yet: wait, don't claim Pro.
    expect(html).toContain('data-testid="upgrade-watcher"');
    expect(html).not.toContain('data-testid="manage"');
    expect(html).not.toContain("You&#x27;re on Pro.");
  });

  test("back from checkout once the webhook has written Pro: the Pro view", async () => {
    getCurrentAccount.mockResolvedValue({ plan: "pro" });
    const html = await render("1");
    expect(html).toContain('data-testid="manage"');
    expect(html).not.toContain('data-testid="upgrade-watcher"');
  });

  test("Clerk Billing not set up: a calm message instead of the table", async () => {
    getCurrentAccount.mockResolvedValue({ plan: "free" });
    isBillingReady.mockResolvedValue(false);
    const html = await render();
    expect(html).toContain("Upgrades aren&#x27;t open yet");
    expect(html).not.toContain('data-testid="pricing-table"');
  });
});
