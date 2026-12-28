import * as React from 'react';

/** Room for any bar stuck to the bottom of the screen. The toaster reads it, so a message never sits on the bar's button. */
export const TOAST_CLEARANCE_VAR = '--toast-clearance';
/** Room for fixed bars only. A page adds it as bottom padding, because a sticky bar already has its own place in the page. */
export const PAGE_CLEARANCE_VAR = '--page-clearance';

/** How much of the bottom of the screen a bar covers, counting anything under it such as a bottom menu. */
export function toastClearance(viewportHeight: number, barTop: number) {
  return Math.round(Math.min(Math.max(viewportHeight - barTop, 0), viewportHeight / 2));
}

type Bar = { visible: boolean; position: string; top: number };

/**
 * The most any bar covers. Two kinds are left out: a hidden bar, whose top reads as 0, and one that is an ordinary
 * part of the page at this width.
 */
export function clearanceFor(viewportHeight: number, bars: readonly Bar[]) {
  const most = (positions: readonly string[]) => Math.max(0, ...bars
    .filter(bar => bar.visible && positions.includes(bar.position))
    .map(bar => toastClearance(viewportHeight, bar.top)));
  return { toast: most(['fixed', 'sticky']), page: most(['fixed']) };
}

/** Tabs keep their bars mounted, so a page can have more than one. */
const bars = new Set<HTMLElement>();

function measure() {
  const { toast, page } = clearanceFor(window.innerHeight, [...bars].map(bar => ({
    visible: bar.getClientRects().length > 0,
    position: getComputedStyle(bar).position,
    top: bar.getBoundingClientRect().top,
  })));
  const { style } = document.documentElement;
  for (const [name, size] of [[TOAST_CLEARANCE_VAR, toast], [PAGE_CLEARANCE_VAR, page]] as const) {
    if (size > 0) style.setProperty(name, `${size}px`);
    else style.removeProperty(name);
  }
}

/** Put the returned ref on a bar fixed or stuck to the bottom of the screen. Messages then appear above it. */
export function useToastClearance() {
  return React.useCallback((bar: HTMLElement | null) => {
    if (!bar) return undefined;
    bars.add(bar);
    measure();
    // The bar grows and shrinks as its lines of text come and go, and drops to nothing when it is hidden.
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    window.addEventListener('resize', measure);
    // A sticky bar leaves the bottom of the screen at the end of its form.
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
      bars.delete(bar);
      measure();
    };
  }, []);
}
