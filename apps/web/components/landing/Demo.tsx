import { APP_NAME } from "@repo/shared";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { Section } from "./Section";

const example = {
  question: "Can I add this to any website?",
  answer:
    "Yes. Copy one script tag from the Install page into your site’s HTML and a chat button appears. It answers from the product info you add as text or PDF.",
};

/** A static picture of the chat. The real widget replaces it in Phase 6. */
export function Demo() {
  return (
    <Section
      id="demo"
      title="See it in action"
      intro="This is a static example of a conversation. It is a picture, not a working chat."
    >
      <figure aria-label="Example conversation" className="landing-reveal mx-auto w-full max-w-md">
        <Card className="flex flex-col gap-4 p-0!">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <span className="font-semibold">Chat with us</span>
            <Badge>Example</Badge>
          </div>
          <div className="flex flex-col gap-3 px-5">
            <p className="ml-auto max-w-[85%] rounded-card rounded-br-sm bg-fg px-4 py-2.5 text-sm text-bg">
              <span className="sr-only">Visitor: </span>
              {example.question}
            </p>
            <p className="mr-auto max-w-[85%] rounded-card rounded-bl-sm border border-line bg-glass px-4 py-2.5 text-sm">
              <span className="sr-only">Bot: </span>
              {example.answer}
            </p>
          </div>
          <p className="border-t border-line px-5 py-3 text-center text-xs text-muted">
            Powered by {APP_NAME}
          </p>
        </Card>
        <figcaption className="mt-3 text-center text-sm text-muted">
          Example only. The live chat will run on this page.
        </figcaption>
      </figure>
    </Section>
  );
}
