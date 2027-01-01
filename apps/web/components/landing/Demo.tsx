import { APP_NAME } from "@repo/shared";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { Section } from "./Section";

const example = {
  question: "Can I add this to any website?",
  answer:
    "Yes. Copy one script tag from the Install page into your site’s HTML and a chat button appears. It answers from the product info you add as text or PDF.",
};

export const LIVE_INTRO = `This page runs the real ${APP_NAME} widget. Open the chat button in the corner and ask it anything about ${APP_NAME}.`;
export const STATIC_INTRO = "This is a static example of a conversation. It is a picture, not a working chat.";

/**
 * An example conversation. With `live` (the landing widget is on the page), it points
 * visitors at the real widget in the corner; without it, it says it's only a picture.
 */
export function Demo({ live = false }: { live?: boolean }) {
  return (
    <Section id="demo" title={live ? "Try it now" : "See it in action"} intro={live ? LIVE_INTRO : STATIC_INTRO}>
      <figure aria-label="Example conversation" className="landing-reveal mx-auto w-full max-w-md">
        <Card className="flex flex-col gap-4 p-0!">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <span className="font-semibold">Chat with us</span>
            <Badge>{live ? "Try asking" : "Example"}</Badge>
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
          {live ? "Ask this or your own question in the chat in the corner." : "Example only."}
        </figcaption>
      </figure>
    </Section>
  );
}
