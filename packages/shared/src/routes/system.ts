/** GET /api/posthog-config */
export interface GetPosthogConfigResponse {
  /** PostHog's public project key. */
  key: string;
  host: string;
}
