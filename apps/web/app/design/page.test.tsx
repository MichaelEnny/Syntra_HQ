import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import DesignPage from "./page";

afterEach(() => {
  vi.unstubAllEnvs();
});

test("shows the components in both themes on a preview", () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  const html = renderToStaticMarkup(<DesignPage />);
  expect(html).toContain('data-theme="dark"');
  expect(html).toContain('data-theme="light"');
});

test("returns 404 in production", () => {
  vi.stubEnv("VERCEL_ENV", "production");
  expect(() => DesignPage()).toThrowError(
    expect.objectContaining({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" }),
  );
});
