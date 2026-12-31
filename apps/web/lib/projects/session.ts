import { auth } from "@clerk/nextjs/server";

/** The signed-in owner's Clerk user id, or null. The proxy already sends 401; this checks again. */
export async function currentUserId(): Promise<string | null> {
  const { userId } = await auth();
  return userId ?? null;
}
