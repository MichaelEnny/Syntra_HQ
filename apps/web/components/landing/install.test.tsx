import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Install, installSnippet } from "./Install";

describe("installSnippet", () => {
  test("uses the app URL when it is set", () => {
    expect(installSnippet("https://app.test")).toBe(
      '<script src="https://app.test/widget.js" data-key="pk_YOUR_PUBLIC_KEY"></script>',
    );
  });

  test("drops a trailing slash from the app URL", () => {
    expect(installSnippet("https://app.test/")).toContain('src="https://app.test/widget.js"');
  });

  test.each([undefined, "", "  "])("falls back to the placeholder when the app URL is %j", (value) => {
    expect(installSnippet(value)).toBe(
      '<script src="https://YOUR-APP-URL/widget.js" data-key="pk_YOUR_PUBLIC_KEY"></script>',
    );
  });
});

describe("Install section", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("shows the app URL from NEXT_PUBLIC_APP_URL when it is set", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.test");
    const html = renderToStaticMarkup(<Install />);
    expect(html).toContain("src=&quot;https://app.test/widget.js&quot;");
    expect(html).toContain("data-key=&quot;pk_YOUR_PUBLIC_KEY&quot;");
  });

  test("shows the placeholder when NEXT_PUBLIC_APP_URL is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", undefined);
    const html = renderToStaticMarkup(<Install />);
    expect(html).toContain("src=&quot;https://YOUR-APP-URL/widget.js&quot;");
    expect(html).toContain("data-key=&quot;pk_YOUR_PUBLIC_KEY&quot;");
  });
});
