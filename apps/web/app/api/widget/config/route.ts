import {
  API_ERROR_STATUS,
  getWidgetConfigQuerySchema,
  type ApiError,
  type ApiErrorCode,
  type GetWidgetConfigResponse,
} from "@repo/shared";
import { createServiceClient } from "../../../../lib/supabase/service";
import { findWidgetConfig, type WidgetConfigLookup } from "../../../../lib/widget/config";
import { WIDGET_CONFIG_CACHE_CONTROL, WIDGET_CORS_HEADERS } from "../../../../lib/widget/http";

// TODO(Phase 3): Arcjet rate limit per route + public key + IP (docs/project.md §3, §9).

function errorResponse(code: ApiErrorCode, message: string): Response {
  const body: ApiError = { error: { code, message } };
  return Response.json(body, {
    status: API_ERROR_STATUS[code],
    headers: { ...WIDGET_CORS_HEADERS, "Cache-Control": "no-store" },
  });
}

/**
 * GET /api/widget/config?key=pk_... → the project's widget config, plan applied.
 * The response is exactly `GetWidgetConfigResponse`: the loader (P2P-T03) relies on it.
 */
export async function GET(request: Request): Promise<Response> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = getWidgetConfigQuerySchema.safeParse(params);
  if (!query.success) return errorResponse("invalid_input", "A valid public key is required.");

  let result: WidgetConfigLookup;
  try {
    result = await findWidgetConfig(createServiceClient(), query.data.key);
  } catch (cause) {
    // A missing variable or a network failure: still a JSON error the loader can read.
    result = { status: "error", message: cause instanceof Error ? cause.message : String(cause) };
  }
  if (result.status === "not_found") return errorResponse("not_found", "No widget for this key.");
  if (result.status === "error") {
    console.error("widget config lookup failed:", result.message);
    return errorResponse("internal_error", "Could not load the widget config.");
  }

  const body: GetWidgetConfigResponse = { config: result.config };
  return Response.json(body, {
    headers: { ...WIDGET_CORS_HEADERS, "Cache-Control": WIDGET_CONFIG_CACHE_CONTROL },
  });
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: WIDGET_CORS_HEADERS });
}
