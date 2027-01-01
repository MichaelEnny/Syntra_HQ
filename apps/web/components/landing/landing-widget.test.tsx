// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import HomePage, { revalidate } from "../../app/page";
import { installSnippet } from "../install/snippet";
import { LIVE_INTRO, STATIC_INTRO } from "./Demo";
import { LANDING_WIDGET_SRC, LandingWidget, landingWidgetKey } from "./LandingWidget";

const KEY = "pk_YZZH56jzQ_qPRPTNLlopHpUr3HkZ2kFTmg28hFih0ZI";

/** Every <script> in the markup, as its attributes. */
function scripts(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return [...doc.querySelectorAll("script")].map((s) => ({
    src: s.getAttribute("src"),
    key: s.getAttribute("data-key"),
    async: s.hasAttribute("async"),
    defer: s.hasAttribute("defer"),
  }));
}

describe("landingWidgetKey", () => {
  test.each([undefined, "", "   "])("null when LANDING_WIDGET_KEY is %j", (value) => {
    expect(landingWidgetKey(value)).toBeNull();
  });

  test("the key, trimmed", () => {
    expect(landingWidgetKey(`  ${KEY}\n`)).toBe(KEY);
  });

  test.each(["sk_secret", "pk_", "pk_has space", 'pk_x"><script>alert(1)</script>'])(
    "null for a value that isn't a public key: %j",
    (value) => {
      expect(landingWidgetKey(value)).toBeNull();
    },
  );
});

describe("LandingWidget", () => {
  test("renders nothing without a key", () => {
    expect(renderToStaticMarkup(<LandingWidget widgetKey={null} />)).toBe("");
  });

  test("renders the install tag, loaded async", () => {
    expect(scripts(renderToStaticMarkup(<LandingWidget widgetKey={KEY} />))).toEqual([
      { src: LANDING_WIDGET_SRC, key: KEY, async: true, defer: false },
    ]);
  });

  test("the same widget path and key attribute as the Install page's tag", () => {
    const [installTag] = scripts(installSnippet("https://app.example", KEY));
    expect(new URL(installTag!.src!).pathname).toBe(LANDING_WIDGET_SRC);
    expect(installTag!.key).toBe(KEY);
  });
});

describe("landing page", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("stays static, regenerated at most every 5 minutes", () => {
    expect(revalidate).toBe(300);
  });

  test("key unset: no script tag, and the static demo", () => {
    vi.stubEnv("LANDING_WIDGET_KEY", "");
    const html = renderToStaticMarkup(<HomePage />);
    expect(scripts(html)).toEqual([]);
    expect(html).toContain(STATIC_INTRO);
    expect(html).not.toContain(LIVE_INTRO);
  });

  test("key set: exactly one script tag with the right src and data-key, async; the demo points at it", () => {
    vi.stubEnv("LANDING_WIDGET_KEY", KEY);
    const html = renderToStaticMarkup(<HomePage />);
    expect(scripts(html)).toEqual([{ src: "/widget.js", key: KEY, async: true, defer: false }]);
    expect(html).toContain(LIVE_INTRO);
    expect(html).not.toContain(STATIC_INTRO);
  });

  test("a key that isn't a public key: no script tag, no error", () => {
    vi.stubEnv("LANDING_WIDGET_KEY", "not-a-key");
    expect(scripts(renderToStaticMarkup(<HomePage />))).toEqual([]);
  });
});
