import * as React from 'react';

/** Set on the page while a Send bar is on screen. The toaster reads it, so a message never sits on the Send button. */
export const TOAST_CLEARANCE_VAR = '--toast-clearance';

/** How much of the bottom of the screen a bar covers, counting anything under it such as a bottom menu. */
export function toastClearance(viewportHeight: number, barTop: number) {
  return Math.round(Math.min(Math.max(viewportHeight - barTop, 0), viewportHeight / 2));
}

/** Put the returned ref on a bar fixed or stuck to the bottom of a phone screen. Messages then appear above it. */
export function useToastClearance() {
  return React.useCallback((bar: HTMLElement | null) => {
    if (!bar) return undefined;
    const root = document.documentElement;
    const measure = () => root.style.setProperty(TOAST_CLEARANCE_VAR, `${toastClearance(window.innerHeight, bar.getBoundingClientRect().top)}px`);
    measure();
    // The bar grows and shrinks as its lines of text come and go.
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty(TOAST_CLEARANCE_VAR);
    };
  }, []);
}
