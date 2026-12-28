import * as React from 'react';

/** Set on the page while a bar is on screen. The toaster reads it, so a message never sits on the bar's button. */
export const TOAST_CLEARANCE_VAR = '--toast-clearance';

/** How much of the bottom of the screen a bar covers, counting anything under it such as a bottom menu. */
export function toastClearance(viewportHeight: number, barTop: number) {
  return Math.round(Math.min(Math.max(viewportHeight - barTop, 0), viewportHeight / 2));
}

type Bar = Pick<HTMLElement, 'getClientRects' | 'getBoundingClientRect'>;

/** The most any bar covers. A bar in a closed tab, or hidden at this width, reports its top as 0, so it is left out. */
export function clearanceFor(viewportHeight: number, bars: Iterable<Bar>) {
  let most = 0;
  for (const bar of bars) {
    if (bar.getClientRects().length > 0) most = Math.max(most, toastClearance(viewportHeight, bar.getBoundingClientRect().top));
  }
  return most;
}

/** Tabs keep their bars mounted, so a page can have more than one. */
const bars = new Set<HTMLElement>();

function measure() {
  const clearance = clearanceFor(window.innerHeight, bars);
  if (clearance > 0) document.documentElement.style.setProperty(TOAST_CLEARANCE_VAR, `${clearance}px`);
  else document.documentElement.style.removeProperty(TOAST_CLEARANCE_VAR);
}

/** Put the returned ref on a bar fixed to the bottom of the screen. Messages then appear above it. */
export function useToastClearance() {
  return React.useCallback((bar: HTMLElement | null) => {
    if (!bar) return undefined;
    bars.add(bar);
    measure();
    // The bar grows and shrinks as its lines of text come and go, and drops to nothing when it is hidden.
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      bars.delete(bar);
      measure();
    };
  }, []);
}
