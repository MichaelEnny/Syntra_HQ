import { SignUp } from "@clerk/nextjs";
import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = { title: `Sign up · ${APP_NAME}` };

export default function SignUpPage() {
  return (
    <Suspense>
      <SignUp />
    </Suspense>
  );
}
