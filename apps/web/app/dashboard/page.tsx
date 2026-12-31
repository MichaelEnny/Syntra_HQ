import { UserButton } from "@clerk/nextjs";
import { currentUser } from "@clerk/nextjs/server";
import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card } from "../../components/ui/Card";
import { SIGN_IN_PATH } from "../../lib/auth/routes";

export const metadata: Metadata = { title: `Dashboard · ${APP_NAME}` };

/** A placeholder. The real dashboard layout is the next task. */
export default async function DashboardPage() {
  const user = await currentUser();
  // The proxy already sends signed-out visitors away; this is a second check.
  if (!user) redirect(SIGN_IN_PATH);

  const email = user.primaryEmailAddress?.emailAddress;

  return (
    <div data-theme="light" className="min-h-screen px-4 py-10">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <header className="flex items-center justify-between gap-3">
          <span className="text-lg font-semibold">{APP_NAME}</span>
          <UserButton />
        </header>
        <Card className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold">You’re signed in</h1>
          <p className="text-sm text-muted">{email ? `Signed in as ${email}.` : "Signed in."}</p>
        </Card>
      </div>
    </div>
  );
}
