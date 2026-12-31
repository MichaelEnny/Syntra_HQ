import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { APP_NAME } from "@repo/shared";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { EmptyState } from "../../components/ui/EmptyState";
import { ErrorState } from "../../components/ui/ErrorState";
import { Input } from "../../components/ui/Input";
import { LoadingState } from "../../components/ui/LoadingState";

// VERCEL_ENV is read on each request, not frozen at build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Design · ${APP_NAME}`,
  robots: { index: false },
};

const themes = ["dark", "light"] as const;

function Gallery({ theme }: { theme: (typeof themes)[number] }) {
  return (
    <section data-theme={theme} aria-label={`${theme} theme`} className="px-4 py-10">
      <div className="mx-auto grid max-w-3xl grid-cols-1 gap-6">
        <h2 className="text-2xl font-semibold capitalize">{theme} theme</h2>

        <Card className="flex flex-col gap-4">
          <h3 className="font-semibold">Buttons</h3>
          <div className="flex flex-wrap gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button disabled>Disabled</Button>
            <Button href="/design" variant="secondary">
              As a link
            </Button>
          </div>
        </Card>

        <Card className="flex flex-col gap-4">
          <h3 className="font-semibold">Inputs</h3>
          <Input label="Project name" placeholder="My website" />
          <Input label="Website" defaultValue="not a url" error="Enter a full URL." />
        </Card>

        <Card className="flex flex-col gap-4">
          <h3 className="font-semibold">Badges and card text</h3>
          <div className="flex flex-wrap gap-3">
            <Badge>Outline</Badge>
            <Badge variant="solid">Solid</Badge>
          </div>
          <p className="text-sm text-muted">Muted text on a glass panel.</p>
        </Card>

        <EmptyState
          title="No projects yet"
          description="Create one to get your widget."
          action={<Button>New project</Button>}
        />
        <LoadingState />
        <ErrorState
          description="We couldn't load your projects."
          action={<Button variant="secondary">Try again</Button>}
        />
      </div>
    </section>
  );
}

export default function DesignPage() {
  if (process.env.VERCEL_ENV === "production") notFound();

  return (
    <main>
      <h1 className="sr-only">{APP_NAME} design components</h1>
      {themes.map((theme) => (
        <Gallery key={theme} theme={theme} />
      ))}
    </main>
  );
}
