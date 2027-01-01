import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Card } from "./Card";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { Input } from "./Input";
import { LoadingState } from "./LoadingState";

const render = renderToStaticMarkup;

describe("Button", () => {
  test("is a button that does not submit forms by default", () => {
    const html = render(<Button>Save</Button>);
    expect(html).toMatch(/^<button type="button"[^>]*>Save<\/button>$/);
  });

  test("keeps the default type when a wrapper forwards undefined", () => {
    expect(render(<Button type={undefined}>Save</Button>)).toContain('type="button"');
  });

  test("keeps an explicit type", () => {
    expect(render(<Button type="submit">Send</Button>)).toContain('type="submit"');
  });

  test("is a link when it has an href", () => {
    const html = render(
      <Button href="/sign-up" variant="ghost">
        Start
      </Button>,
    );
    expect(html).toMatch(/^<a [^>]*href="\/sign-up"[^>]*>Start<\/a>$/);
    expect(html).not.toContain("type=");
  });
});

describe("Input", () => {
  const attribute = (html: string, name: string) => html.match(new RegExp(` ${name}="([^"]*)"`))?.[1];

  test("ties the label to the field", () => {
    const html = render(<Input label="Email" />);
    expect(attribute(html, "for")).toBeTruthy();
    expect(attribute(html, "for")).toBe(attribute(html, "id"));
    expect(html).not.toContain("aria-invalid");
    expect(html).not.toContain("aria-describedby");
  });

  test("ties the error to the field and keeps the caller's description", () => {
    const html = render(
      <Input id="email" label="Email" error="Enter an email" aria-describedby="hint" />,
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="hint email-error"');
    expect(html).toMatch(/<p id="email-error"[^>]*>Enter an email<\/p>/);
  });
});

describe("Card, Badge and states", () => {
  test("Card and Badge render their content", () => {
    expect(render(<Card>Panel</Card>)).toContain("Panel");
    expect(render(<Badge>New</Badge>)).toContain("New");
  });

  test("EmptyState renders title, description and action", () => {
    const html = render(
      <EmptyState title="No projects" description="Make one" action={<Button>New</Button>} />,
    );
    expect(html).toContain("No projects");
    expect(html).toContain("Make one");
    expect(html).toContain("<button");
  });

  test("LoadingState is announced as a status", () => {
    const html = render(<LoadingState />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading…");
  });

  test("ErrorState is announced as an alert", () => {
    const html = render(<ErrorState description="Try again" />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Something went wrong");
    expect(html).toContain("Try again");
  });
});

describe("heading level of the states", () => {
  test("EmptyState and ErrorState use h2 by default", () => {
    expect(render(<EmptyState title="No projects" />)).toContain("<h2");
    expect(render(<ErrorState title="Broken" />)).toContain("<h2");
  });

  test("headingLevel 1 makes the title the page's h1 (not-found and error pages)", () => {
    const empty = render(<EmptyState headingLevel={1} title="Project not found" />);
    const error = render(<ErrorState headingLevel={1} title="We couldn’t load it" />);
    expect(empty).toContain("<h1");
    expect(empty).not.toContain("<h2");
    expect(error).toContain("<h1");
  });
});

describe("tap targets", () => {
  test("Button and Input are at least 44 px tall", () => {
    expect(render(<Button>Go</Button>)).toContain("min-h-11");
    expect(render(<Input label="Name" />)).toContain("min-h-11");
  });
});
