import { PUBLIC_KEY_PREFIX } from "@repo/shared";
import { Card } from "../ui/Card";
import { Section } from "./Section";

/** Placeholders only. The dashboard's Install page gives the real tag with the project's key. */
export const INSTALL_SNIPPET = `<script src="https://YOUR-APP-URL/widget.js" data-key="${PUBLIC_KEY_PREFIX}YOUR_PUBLIC_KEY"></script>`;

export function Install() {
  return (
    <Section
      id="install"
      title="One tag to install"
      intro="Paste this before the closing </body> tag. Your dashboard gives you the tag with your own key."
    >
      <Card className="landing-reveal min-w-0 p-0!">
        <pre className="overflow-x-auto p-5 text-sm">
          <code>{INSTALL_SNIPPET}</code>
        </pre>
      </Card>
    </Section>
  );
}
