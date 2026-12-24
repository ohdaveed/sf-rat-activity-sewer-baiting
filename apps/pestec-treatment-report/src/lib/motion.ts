type MotionSetting = { matchMedia?: (query: string) => { matches: boolean } };

/** How a scroll started by the page should move. It jumps when the phone is set to reduce motion, which CSS alone can't do for these. */
export function scrollBehavior(win: MotionSetting = window): ScrollBehavior {
  return win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}
