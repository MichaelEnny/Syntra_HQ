import { API_ERROR_STATUS, type ApiError, type ApiErrorCode } from "@repo/shared";

/** Every error response: `{ error: { code, message } }` with the code's status. */
export function errorResponse(code: ApiErrorCode, message: string): Response {
  const body: ApiError = { error: { code, message } };
  return Response.json(body, { status: API_ERROR_STATUS[code] });
}

export const unauthorized = () => errorResponse("unauthorized", "Sign in to use this route.");
export const notFound = () => errorResponse("not_found", "No such project.");

/** Logs the cause on the server; the client gets a generic message. */
export function internalError(context: string, cause: unknown): Response {
  console.error(`${context}:`, cause instanceof Error ? cause.message : cause);
  return errorResponse("internal_error", "Something went wrong. Try again.");
}

/** The request's JSON body, or undefined when it isn't JSON. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}
