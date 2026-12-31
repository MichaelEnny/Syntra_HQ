export const MOCK_REPLY = "This is a test reply. Real answers arrive soon.";
export const MOCK_REPLY_DELAY_MS = 1000;

/**
 * Stands in for the chat route until Phase 3. Phase 3 replaces this one function
 * with the real `POST /api/widget/chat` call.
 */
export async function getReply(
  _message: string,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<string> {
  await wait(MOCK_REPLY_DELAY_MS);
  return MOCK_REPLY;
}
