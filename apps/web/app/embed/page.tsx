import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import { ChatPanel } from "../../components/embed/ChatPanel";
import { getEmbedConfig } from "../../lib/embed/config";

export const metadata: Metadata = { title: `Chat · ${APP_NAME}`, robots: { index: false } };

type Props = { searchParams: Promise<{ key?: string | string[] }> };

export default async function EmbedPage({ searchParams }: Props) {
  const { key } = await searchParams;
  const publicKey = typeof key === "string" ? key : undefined;
  const config = await getEmbedConfig(publicKey);

  return (
    <div data-theme="light" className="min-h-dvh">
      {config && publicKey ? (
        <ChatPanel config={config} publicKey={publicKey} />
      ) : (
        // A bad key gets a quiet message, not the panel.
        <div role="status" className="flex h-dvh items-center justify-center p-6 text-center">
          <p className="text-sm text-muted">This chat isn’t available right now.</p>
        </div>
      )}
    </div>
  );
}
