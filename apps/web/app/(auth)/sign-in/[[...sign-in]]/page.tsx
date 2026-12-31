import { SignIn } from "@clerk/nextjs";
import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = { title: `Sign in · ${APP_NAME}` };

export default function SignInPage() {
  return (
    <Suspense>
      <SignIn />
    </Suspense>
  );
}
