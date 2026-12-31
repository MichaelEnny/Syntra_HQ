import { publicKeySchema } from "@repo/shared";
import { describe, expect, test } from "vitest";
import { appOrigin, installSnippet } from "./snippet";

const headers = (values: Record<string, string>) => new Headers(values);

describe("appOrigin", () => {
  test("uses NEXT_PUBLIC_APP_URL when it is set, without a trailing slash", () => {
    const request = headers({ host: "preview-abc.vercel.app" });
    expect(appOrigin("https://app.askwell.test/", request)).toBe("https://app.askwell.test");
    expect(appOrigin("  https://app.askwell.test  ", request)).toBe("https://app.askwell.test");
  });

  test.each([undefined, "", "   "])("falls back to the request's origin when it is %j", (appUrl) => {
    expect(
      appOrigin(appUrl, headers({ "x-forwarded-host": "preview-abc.vercel.app", "x-forwarded-proto": "https" })),
    ).toBe("https://preview-abc.vercel.app");
  });

  test("prefers the forwarded host to Host, and takes the first of a list", () => {
    expect(
      appOrigin(
        undefined,
        headers({ host: "internal:3000", "x-forwarded-host": "a.example, b.example", "x-forwarded-proto": "https, http" }),
      ),
    ).toBe("https://a.example");
  });

  test("with no forwarded proto: https, except http for localhost", () => {
    expect(appOrigin(undefined, headers({ host: "app.example" }))).toBe("https://app.example");
    expect(appOrigin(undefined, headers({ host: "localhost:3000" }))).toBe("http://localhost:3000");
    expect(appOrigin(undefined, headers({ host: "127.0.0.1:3000" }))).toBe("http://127.0.0.1:3000");
  });

  test("is null when nothing names the host", () => {
    expect(appOrigin(undefined, headers({}))).toBeNull();
  });
});

describe("installSnippet", () => {
  test("is the script tag with the origin and the project's key", () => {
    const key = "pk_Abc123-_xyz";
    expect(publicKeySchema.safeParse(key).success).toBe(true);
    expect(installSnippet("https://preview-abc.vercel.app", key)).toBe(
      '<script src="https://preview-abc.vercel.app/widget.js" data-key="pk_Abc123-_xyz"></script>',
    );
  });
});
