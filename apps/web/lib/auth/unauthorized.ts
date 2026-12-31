import type { ApiError } from "@repo/shared";

export const UNAUTHORIZED_BODY: ApiError = {
  error: { code: "unauthorized", message: "Sign in to use this route." },
};
