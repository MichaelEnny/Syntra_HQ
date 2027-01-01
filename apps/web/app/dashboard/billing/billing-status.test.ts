import { afterEach, describe, expect, test, vi } from "vitest";

const getPlanList = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({ clerkClient: async () => ({ billing: { getPlanList } }) }));

const { isBillingReady } = await import("./billing-status");

afterEach(() => {
  getPlanList.mockReset();
  vi.restoreAllMocks();
});

describe("isBillingReady", () => {
  test("ready when Clerk has a user plan with slug pro", async () => {
    getPlanList.mockResolvedValue({ data: [{ slug: "free" }, { slug: "pro" }], totalCount: 2 });
    expect(await isBillingReady()).toBe(true);
    expect(getPlanList).toHaveBeenCalledWith({ payerType: "user" });
  });

  test("not ready when there is no pro plan", async () => {
    getPlanList.mockResolvedValue({ data: [{ slug: "free" }], totalCount: 1 });
    expect(await isBillingReady()).toBe(false);
  });

  test("not ready, without throwing, when Billing is off", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    getPlanList.mockRejectedValue(new Error("billing is disabled"));
    expect(await isBillingReady()).toBe(false);
    expect(console.warn).toHaveBeenCalled();
  });
});
