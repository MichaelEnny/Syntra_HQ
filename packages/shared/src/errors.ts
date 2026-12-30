export const API_ERROR_STATUS = {
  invalid_input: 400,
  message_blocked: 400,
  unauthorized: 401,
  plan_required: 402,
  plan_limit_reached: 402,
  not_found: 404,
  rate_limited: 429,
  quota_reached: 429,
  internal_error: 500,
} as const;

export type ApiErrorCode = keyof typeof API_ERROR_STATUS;

export interface ApiError {
  error: { code: ApiErrorCode; message: string };
}
