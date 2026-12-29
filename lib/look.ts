/**
 * Which look a request gets: Paper and Night (new) or the old one. DESIGN.md
 * section 8. One rule, read by middleware.ts, app/layout.tsx and the two
 * CDN-cached routes, whose copies are always in the default look.
 */

export const LOOK_COOKIE = 'bp_look';

/**
 * New on the preview deployment and locally, old in production, so preview can
 * be merged to main before the switch without switching anyone.
 * THE SWITCH: replace the right-hand side with `true`. Undo: put it back.
 */
export const NEW_LOOK_DEFAULT: boolean = process.env.VERCEL_ENV === 'preview' || process.env.NODE_ENV === 'development';

/** The cookie wins (set at /next and /next/off), else the default. */
export const isNewLook = (cookie: string | undefined, newDefault = NEW_LOOK_DEFAULT): boolean =>
  cookie === 'next' || (newDefault && cookie !== 'old');
