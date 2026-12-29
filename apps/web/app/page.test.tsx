import { APP_NAME } from "@repo/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import HomePage from "./page";

test("the home page shows the app name", () => {
  expect(renderToStaticMarkup(<HomePage />)).toContain(APP_NAME);
});
