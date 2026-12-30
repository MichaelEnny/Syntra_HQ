import { z } from "zod";
import {
  MAX_PROJECT_NAME_CHARS,
  MAX_WIDGET_HEADER_CHARS,
  MAX_WIDGET_LABEL_CHARS,
} from "../constants";
import {
  WIDGET_ANIMATIONS,
  WIDGET_POSITIONS,
  type Project,
  type WidgetConfig,
} from "../domain";
import { idParamsSchema, requiredText, type IdParams } from "./common";

const projectNameSchema = requiredText(MAX_PROJECT_NAME_CHARS);

/** GET /api/projects */
export interface ListProjectsResponse {
  projects: Project[];
}

/** POST /api/projects */
export const createProjectBodySchema = z.object({ name: projectNameSchema });
export type CreateProjectRequest = z.infer<typeof createProjectBodySchema>;
export interface CreateProjectResponse {
  project: Project;
}

/** PATCH /api/projects/:id */
export const updateProjectParamsSchema = idParamsSchema;
export type UpdateProjectParams = IdParams;
export const updateProjectBodySchema = z.object({ name: projectNameSchema });
export type UpdateProjectRequest = z.infer<typeof updateProjectBodySchema>;
export interface UpdateProjectResponse {
  project: Project;
}

/** DELETE /api/projects/:id */
export const deleteProjectParamsSchema = idParamsSchema;
export type DeleteProjectParams = IdParams;
/** 204, no body. */
export type DeleteProjectResponse = undefined;

/** Every field of a widget config. Whether the plan allows it is checked separately. */
export const widgetConfigSchema = z.strictObject({
  buttonColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  position: z.enum(WIDGET_POSITIONS),
  label: requiredText(MAX_WIDGET_LABEL_CHARS),
  animation: z.enum(WIDGET_ANIMATIONS),
  headerText: requiredText(MAX_WIDGET_HEADER_CHARS),
  showBadge: z.boolean(),
}) satisfies z.ZodType<WidgetConfig>;

/** PATCH /api/projects/:id/config */
export const updateConfigParamsSchema = idParamsSchema;
export type UpdateConfigParams = IdParams;
export const updateConfigBodySchema = widgetConfigSchema
  .partial()
  .refine((config) => Object.values(config).some((value) => value !== undefined), {
    message: "Send at least one field",
  });
export type UpdateConfigRequest = z.infer<typeof updateConfigBodySchema>;
export interface UpdateConfigResponse {
  config: WidgetConfig;
}
