import type {
  ApiError,
  ApiErrorCode,
  CreateProjectResponse,
  Project,
  UpdateProjectResponse,
} from "@repo/shared";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; code: ApiErrorCode | "network_error"; message: string };

const NETWORK_ERROR = {
  ok: false,
  code: "network_error",
  message: "Couldn’t reach the server. Check your connection and try again.",
} as const;

/** A JSON call to our API: `{ ok, data }`, or the `{ error }` body's code and message. */
export async function call<T>(path: string, init: RequestInit, read: (res: Response) => Promise<T>): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { "Content-Type": "application/json", ...init.headers },
    });
  } catch {
    return NETWORK_ERROR;
  }
  if (res.ok) return { ok: true, data: await read(res) };
  // An empty, non-JSON or unexpected error body falls back to the generic error.
  const body = (await res.json().catch(() => null)) as Partial<ApiError> | null;
  return {
    ok: false,
    code: body?.error?.code ?? "internal_error",
    message: body?.error?.message ?? "Something went wrong. Try again.",
  };
}

export const createProject = (name: string) =>
  call<Project>("/api/projects", { method: "POST", body: JSON.stringify({ name }) }, async (res) =>
    ((await res.json()) as CreateProjectResponse).project,
  );

export const renameProject = (id: string, name: string) =>
  call<Project>(
    `/api/projects/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify({ name }) },
    async (res) => ((await res.json()) as UpdateProjectResponse).project,
  );

export const deleteProject = (id: string) =>
  call<null>(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" }, async () => null);
