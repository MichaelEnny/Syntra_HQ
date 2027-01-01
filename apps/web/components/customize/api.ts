import type { UpdateConfigRequest, UpdateConfigResponse, WidgetConfig } from "@repo/shared";
import { call } from "../projects/api";

/** PATCH /api/projects/:id/config. The server checks the plan (402 for Free). */
export const saveConfig = (projectId: string, changes: UpdateConfigRequest) =>
  call<WidgetConfig>(
    `/api/projects/${encodeURIComponent(projectId)}/config`,
    { method: "PATCH", body: JSON.stringify(changes) },
    async (res) => ((await res.json()) as UpdateConfigResponse).config,
  );
