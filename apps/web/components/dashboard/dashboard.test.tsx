import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/billing" }));

const { MobileMenu } = await import("./MobileMenu");
const { NAV_ITEMS, isActive } = await import("./nav");

describe("navigation", () => {
  test("has Projects and Billing only", () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(["Projects", "Billing"]);
  });

  test.each(NAV_ITEMS.map((i) => [i.href]))("%s opens a real page", (href) => {
    const page = join(__dirname, "../../app", href, "page.tsx");
    expect(existsSync(page), page).toBe(true);
  });

  test("marks the active item", () => {
    expect(isActive("/dashboard", "/dashboard")).toBe(true);
    expect(isActive("/dashboard/billing", "/dashboard")).toBe(false);
    expect(isActive("/dashboard/billing", "/dashboard/billing")).toBe(true);
    expect(isActive("/dashboard/billingx", "/dashboard/billing")).toBe(false);
  });
});

describe("MobileMenu", () => {
  test("starts closed, with a labelled button that controls the panel", () => {
    const html = renderToStaticMarkup(<MobileMenu />);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"/);
    const controls = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(controls).toBeTruthy();
    expect(html).toMatch(new RegExp(`id="${controls}"[^>]*hidden=""`));
    expect(html).toContain("Open menu");
    expect(html).toContain('aria-current="page"');
  });
});
