// @vitest-environment jsdom
import { DEFAULT_WIDGET_CONFIG, type Plan, type WidgetConfig } from "@repo/shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { NAV_ITEMS } from "../dashboard/nav";
import { BILLING_PATH, CustomizeForm, SAVED_MESSAGE, changedFields, formError } from "./CustomizeForm";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PROJECT = "00000000-0000-4000-8000-000000000001";
const stored: WidgetConfig = { ...DEFAULT_WIDGET_CONFIG };

let container: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

function render(plan: Plan, config: WidgetConfig = stored) {
  act(() => root.render(<CustomizeForm projectId={PROJECT} plan={plan} config={config} />));
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const q = <T extends HTMLElement>(selector: string) => container.querySelector<T>(selector);
const byTestId = (id: string) => q<HTMLElement>(`[data-testid="${id}"]`);
const inputLabelled = (text: string) => {
  const label = [...container.querySelectorAll("label")].find((l) => l.textContent?.startsWith(text));
  return container.querySelector<HTMLInputElement>(`#${CSS.escape(label!.htmlFor)}`)!;
};
const radio = (name: string, value: string) => q<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!;
const saveButton = () => [...container.querySelectorAll("button")].find((b) => /^Sav/.test(b.textContent ?? ""))!;
const form = () => q<HTMLFormElement>("form")!;

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const click = (el: HTMLElement) => act(() => el.click());
const submit = async () => {
  await act(async () => form().requestSubmit());
};

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("CustomizeForm: Free", () => {
  test("renders locked, with the upgrade prompt linking to Billing", () => {
    render("free");
    const prompt = byTestId("upgrade-prompt")!;
    expect(prompt.textContent).toContain("Pro feature");
    expect(prompt.querySelector("a")!.getAttribute("href")).toBe(BILLING_PATH);
    expect(q<HTMLFieldSetElement>("form fieldset")!.disabled).toBe(true);
    expect(saveButton().disabled).toBe(true);
  });

  test("the preview shows the badge: Free always has it", () => {
    render("free", { ...stored, showBadge: false });
    expect(byTestId("preview-badge")).not.toBeNull();
  });

  test("submitting anyway sends nothing", async () => {
    render("free");
    await submit();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("the Billing link is the dashboard's Billing page", () => {
    expect(NAV_ITEMS.find((item) => item.label === "Billing")?.href).toBe(BILLING_PATH);
  });
});

describe("CustomizeForm: Pro", () => {
  test("unlocked, no upgrade prompt, Save disabled until something changes", () => {
    render("pro");
    expect(byTestId("upgrade-prompt")).toBeNull();
    expect(q<HTMLFieldSetElement>("form fieldset")!.disabled).toBe(false);
    expect(saveButton().disabled).toBe(true);
  });

  test("saves only the changed fields and shows the success message", async () => {
    const saved = { ...stored, buttonColor: "#e11d48", label: "Ask us" };
    fetchMock.mockResolvedValue(json(200, { config: saved }));
    render("pro");

    type(inputLabelled("Button color"), "#e11d48");
    type(inputLabelled("Button label"), "  Ask us  ");
    await submit();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe(`/api/projects/${PROJECT}/config`);
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ buttonColor: "#e11d48", label: "Ask us" });
    expect(container.querySelector('[role="status"]')!.textContent).toBe(SAVED_MESSAGE);
    expect(SAVED_MESSAGE).toContain("Changes reach your site within about a minute.");
    // What's stored now is the baseline: nothing left to save.
    expect(saveButton().disabled).toBe(true);
  });

  test("a 402 from the server locks the form and shows the upgrade prompt", async () => {
    fetchMock.mockResolvedValue(
      json(402, { error: { code: "plan_required", message: "Customizing the widget needs the Pro plan." } }),
    );
    render("pro");
    type(inputLabelled("Header text"), "Hello there");
    await submit();

    expect(byTestId("upgrade-prompt")).not.toBeNull();
    expect(q<HTMLFieldSetElement>("form fieldset")!.disabled).toBe(true);
    expect(container.querySelector('[role="status"]')!.textContent).toBe("");
  });

  test("another error shows the server's message and keeps the edits", async () => {
    fetchMock.mockResolvedValue(json(500, { error: { code: "internal_error", message: "Something went wrong. Try again." } }));
    render("pro");
    type(inputLabelled("Header text"), "Hello there");
    await submit();

    expect(container.querySelector('[role="status"]')!.textContent).toBe("Something went wrong. Try again.");
    expect(inputLabelled("Header text").value).toBe("Hello there");
    expect(saveButton().disabled).toBe(false);
  });

  test("an invalid color or empty text can't be saved", () => {
    render("pro");
    type(inputLabelled("Button color"), "#12");
    expect(saveButton().disabled).toBe(true);
    type(inputLabelled("Button color"), "#123456");
    type(inputLabelled("Button label"), "   ");
    expect(saveButton().disabled).toBe(true);
    expect(container.textContent).toContain("Enter a button label.");
  });
});

describe("live preview", () => {
  test("updates as the fields change", () => {
    render("pro");
    const launcher = () => byTestId("preview-launcher")!;

    type(inputLabelled("Button color"), "#ffffff");
    expect(launcher().style.background).toBe("rgb(255, 255, 255)");
    // The widget's own contrast rule: black text on a light button.
    expect(launcher().style.color).toBe("rgb(0, 0, 0)");

    type(inputLabelled("Button label"), "Need help?");
    expect(launcher().textContent).toBe("Need help?");

    type(inputLabelled("Header text"), "Support");
    expect(byTestId("preview-header")!.textContent).toBe("Support");

    click(radio("position", "top-left"));
    const stage = byTestId("preview-stage")!;
    expect(stage.className).toContain("justify-start");
    expect(stage.className).toContain("items-start");
    // Top corners: the launcher comes first, then the panel below it.
    expect(stage.firstElementChild).toBe(launcher());

    expect(byTestId("preview-badge")).toBeNull();
    click(q<HTMLInputElement>('input[type="checkbox"]')!);
    expect(byTestId("preview-badge")).not.toBeNull();
  });

  test("an invalid color keeps the last valid one in the preview", () => {
    render("pro", { ...stored, buttonColor: "#112233" });
    type(inputLabelled("Button color"), "#zz");
    expect(byTestId("preview-launcher")!.style.background).toBe("rgb(17, 34, 51)");
  });

  test("label and header text render as text, never HTML", () => {
    render("pro");
    const html = `<img src=x onerror="alert(1)">`;
    type(inputLabelled("Button label"), html);
    type(inputLabelled("Header text"), html);
    expect(byTestId("preview-launcher")!.textContent).toBe(html);
    expect(byTestId("preview-header")!.textContent).toBe(html);
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("changedFields", () => {
  test("empty when nothing changed", () => {
    expect(changedFields(stored, { ...stored })).toEqual({});
  });

  test("only the differing fields, with text trimmed", () => {
    expect(changedFields(stored, { ...stored, label: " Help ", showBadge: true })).toEqual({
      label: "Help",
      showBadge: true,
    });
  });

  test("whitespace around unchanged text isn't a change", () => {
    expect(changedFields(stored, { ...stored, headerText: ` ${stored.headerText} ` })).toEqual({});
  });
});

describe("formError", () => {
  test.each([
    [{ buttonColor: "red" }, "Enter the button color as #rrggbb."],
    [{ label: " " }, "Enter a button label."],
    [{ headerText: "" }, "Enter the header text."],
  ])("%j → %s", (over, message) => {
    expect(formError({ ...stored, ...over })).toBe(message);
  });

  test("null for a valid config", () => {
    expect(formError(stored)).toBeNull();
  });
});
