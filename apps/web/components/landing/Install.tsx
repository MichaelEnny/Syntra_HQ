import { PUBLIC_KEY_PREFIX } from "@repo/shared";
import { installSnippet as buildSnippet } from "../install/snippet";
import { Card } from "../ui/Card";
import { Section } from "./Section";

export const APP_URL_PLACEHOLDER = "https://YOUR-APP-URL";
export const PUBLIC_KEY_PLACEHOLDER = `${PUBLIC_KEY_PREFIX}YOUR_PUBLIC_KEY`;

/**
 * The install tag shown on the landing page. The host is the app's URL when it's set,
 * a placeholder otherwise. The key is always a placeholder: the dashboard's Install
 * page (§6.9) gives the real tag with the project's key.
 */
export function installSnippet(appUrl: string | undefined): string {
  const host = appUrl?.trim().replace(/\/+$/, "") || APP_URL_PLACEHOLDER;
  // The same tag builder as the dashboard's Install page, so the two can't drift.
  return buildSnippet(host, PUBLIC_KEY_PLACEHOLDER);
}

export function Install() {
  // Inlined by Next at build time, so the page stays static.
  const snippet = installSnippet(process.env.NEXT_PUBLIC_APP_URL);
  return (
    <Section
      id="install"
      title="One tag to install"
      intro="Paste this before the closing </body> tag. Your dashboard gives you the tag with your own key."
    >
      <Card className="landing-reveal min-w-0 p-0!">
        <pre className="overflow-x-auto p-5 text-sm">
          <code>{snippet}</code>
        </pre>
      </Card>
    </Section>
  );
}
