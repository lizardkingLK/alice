/** Soft elevation shared by backlog cards and board columns (productivity parity). */
export const SURFACE_ELEVATION_SHADOW =
  'shadow-[inset_0_1px_0_color-mix(in_oklch,white_35%,transparent),0_8px_28px_color-mix(in_oklch,var(--foreground)_6%,transparent)]';

/** @deprecated Prefer `SURFACE_ELEVATION_SHADOW` — kept for backlog call sites. */
export const BACKLOG_SURFACE_SHADOW = SURFACE_ELEVATION_SHADOW;
