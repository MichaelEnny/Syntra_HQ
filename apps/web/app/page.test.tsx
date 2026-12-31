import { APP_NAME, PLAN_LIMITS, PRO_PRICE_USD_PER_MONTH } from "@repo/shared";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Pricing } from "../components/landing/Pricing";
import HomePage, { metadata } from "./page";

const html = renderToStaticMarkup(<HomePage />);

const section = (markup: string, id: string) => {
  const start = markup.indexOf(`id="${id}"`);
  return markup.slice(start, markup.indexOf("</section>", start));
};

describe("home page", () => {
  test("shows every section in order", () => {
    const markers = [
      "<header",
      'aria-labelledby="hero-title"',
      'id="how-it-works"',
      'id="demo"',
      'id="pricing"',
      'id="install"',
      "<footer",
    ];
    const positions = markers.map((m) => html.indexOf(m));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  test("the header has the app name, Sign in and Start free", () => {
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    expect(header).toContain(APP_NAME);
    expect(header).toMatch(/<a [^>]*href="\/sign-in"[^>]*>Sign in<\/a>/);
    expect(header).toMatch(/<a [^>]*href="\/sign-up"[^>]*>Start free<\/a>/);
  });

  test("the demo is a labelled example with no input that looks usable", () => {
    expect(section(html, "demo")).toContain("Example");
    expect(html).not.toMatch(/<(input|textarea|form|button)\b/);
  });

  test("the install snippet has an obvious placeholder key", () => {
    expect(section(html, "install")).toContain("data-key=&quot;pk_YOUR_PUBLIC_KEY&quot;");
  });

  test("uses the dark theme", () => {
    expect(html).toMatch(/^<div data-theme="dark"/);
  });

  test("title and description use the app name", () => {
    expect(String(metadata.title)).toContain(APP_NAME);
    expect(metadata.description).toContain(APP_NAME);
    expect(metadata.openGraph?.title).toBe(APP_NAME);
  });
});

describe("pricing", () => {
  const pricing = renderToStaticMarkup(<Pricing />);
  const card = (plan: string) => {
    const start = pricing.indexOf(`data-plan="${plan}"`);
    const next = pricing.indexOf("data-plan=", start + 1);
    return pricing.slice(start, next === -1 ? undefined : next);
  };

  /** Each feature line's full text, without tags or the decorative dash. */
  const features = (plan: string) =>
    [...card(plan).matchAll(/<li\b[^>]*>(.*?)<\/li>/g)].map((m) =>
      m[1]!.replace(/<span aria-hidden="true"[^>]*>.*?<\/span>/, "").replace(/<[^>]+>/g, ""),
    );
  const n = (value: number) => value.toLocaleString("en-US");
  const plural = (value: number, one: string, many: string) => `${n(value)} ${value === 1 ? one : many}`;

  test("shows the Pro price from PRO_PRICE_USD_PER_MONTH", () => {
    // `>…<` makes it the whole text node, so $190 can't pass for $19.
    expect(card("pro")).toContain(`>$${PRO_PRICE_USD_PER_MONTH}<`);
    expect(card("free")).toContain(">$0<");
  });

  test.each(["free", "pro"] as const)("the %s card shows the limits from PLAN_LIMITS", (plan) => {
    const limits = PLAN_LIMITS[plan];
    const lines = features(plan);
    expect(lines).toContain(plural(limits.projects, "project", "projects"));
    expect(lines).toContain(`${plural(limits.messagesPerMonth, "message", "messages")} a month per project`);
    expect(lines).toContain(
      `${plural(limits.knowledgeSources, "knowledge source", "knowledge sources")} per project (files or pasted text)`,
    );
    expect(lines).toContain(limits.customize.buttonColor ? "Any button color" : "Default button color");
    expect(lines).toContain(limits.customize.hideBadge ? "Hide the “Powered by” badge" : "“Powered by” badge shown");
  });
});

test("the app name is never typed into the landing page", () => {
  const dir = join(__dirname, "../components/landing");
  const files = [join(__dirname, "page.tsx"), ...readdirSync(dir).map((f) => join(dir, f))];
  for (const file of files) {
    expect(readFileSync(file, "utf8"), file).not.toMatch(new RegExp(APP_NAME, "i"));
  }
});
