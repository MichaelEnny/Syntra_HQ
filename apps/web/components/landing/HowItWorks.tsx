import { Card } from "../ui/Card";
import { Section } from "./Section";

const steps = [
  {
    title: "Add your product info",
    body: "Paste text or upload a PDF: docs, FAQs, pricing, policies.",
  },
  {
    title: "Paste one script tag",
    body: "Copy the tag from your dashboard into your site’s HTML. A chat button appears.",
  },
  {
    title: "Visitors get answers",
    body: "The bot answers from your info. Read every conversation in your dashboard.",
  },
];

export function HowItWorks() {
  return (
    <Section id="how-it-works" title="How it works" intro="Three steps from sign-up to answers on your site.">
      <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title} className="landing-reveal">
            <Card className="flex h-full flex-col gap-3">
              <span
                aria-hidden="true"
                className="flex size-8 items-center justify-center rounded-full border border-field text-sm font-semibold"
              >
                {i + 1}
              </span>
              <h3 className="text-lg font-semibold">{step.title}</h3>
              <p className="text-sm text-muted">{step.body}</p>
            </Card>
          </li>
        ))}
      </ol>
    </Section>
  );
}
