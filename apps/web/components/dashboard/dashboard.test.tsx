import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/billing" }));

const { MobileMenu } = await import("./MobileMenu");
const { ThemeProvider } = await import("./ThemeProvider");
const { ThemeSwitch } = await import("./ThemeSwitch");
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
    const html = renderToStaticMarkup(<ThemeProvider initial="system"><MobileMenu /></ThemeProvider>);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"/);
    const controls = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(controls).toBeTruthy();
    expect(html).toMatch(new RegExp(`id="${controls}"[^>]*hidden=""`));
    expect(html).toContain("Open menu");
    expect(html).toContain('aria-current="page"');
  });
});

describe("theme", () => {
  test.each(["light", "dark", "system"] as const)("the wrapper renders data-theme=%s from the server's choice", (theme) => {
    const html = renderToStaticMarkup(<ThemeProvider initial={theme}><p>x</p></ThemeProvider>);
    expect(html).toMatch(new RegExp(`^<div data-theme="${theme}"`));
  });

  test("the switch is a labelled radio group with the current choice checked", () => {
    const html = renderToStaticMarkup(<ThemeProvider initial="dark"><ThemeSwitch /></ThemeProvider>);
    expect(html).toContain("<fieldset");
    expect(html).toMatch(/<legend[^>]*>Theme<\/legend>/);
    const radios = [...html.matchAll(/<input type="radio"[^>]*>/g)].map((m) => m[0]);
    expect(radios).toHaveLength(3);
    expect(radios.filter((r) => r.includes('checked=""'))).toEqual([expect.stringContaining('value="dark"')]);
    expect(new Set(radios.map((r) => r.match(/name="([^"]+)"/)?.[1])).size).toBe(1);
    for (const label of ["Light", "Dark", "System"]) expect(html).toContain(`>${label}</span>`);
  });

  test("compact mode keeps the words for screen readers", () => {
    const html = renderToStaticMarkup(<ThemeProvider initial="system"><ThemeSwitch compact /></ThemeProvider>);
    expect(html).toContain('<span class="sr-only">System</span>');
  });

  test("the mobile menu contains the theme switch", () => {
    const html = renderToStaticMarkup(<ThemeProvider initial="system"><MobileMenu /></ThemeProvider>);
    expect(html).toMatch(/<legend[^>]*>Theme<\/legend>/);
  });
});
