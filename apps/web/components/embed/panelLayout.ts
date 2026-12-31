/**
 * Below EMBED_MOBILE_BREAKPOINT_PX the panel fills the screen with no frame. At and above it,
 * it gets the rounded glass frame. Tailwind needs the breakpoint written out, so a test checks
 * that this matches the shared constant.
 */
export const PANEL_FRAME_CLASSES =
  "min-[480px]:rounded-card min-[480px]:border min-[480px]:border-line min-[480px]:shadow-glass";
