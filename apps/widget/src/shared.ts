// The loader imports these files directly, not "@repo/shared": the package index pulls in
// zod, and widget.js must stay small. Each file here has no library imports.
export { EMBED_MOBILE_BREAKPOINT_PX, MAX_WIDGET_LABEL_CHARS, PUBLIC_KEY_PREFIX } from "../../../packages/shared/src/constants";
export {
  WIDGET_ANIMATIONS,
  WIDGET_POSITIONS,
  type WidgetConfig,
} from "../../../packages/shared/src/domain";
export { EMBED_MESSAGE_SOURCE, embedMessage, parsePanelMessage } from "../../../packages/shared/src/embed";
