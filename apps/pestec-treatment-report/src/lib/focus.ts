import { scrollBehavior } from '../../../rat-complaint-reports/src/lib/motion';

type Found<T> = { querySelector: (selector: string) => T | null };
type Message<T> = { closest: (selector: string) => Found<T> | null };

/** A question on the page. `Field` carries it, so a message can find the question it belongs to. */
export const FIELD = '[data-field]';
const CONTROLS = 'input:not([type="file"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])';

/** The first answer marked wrong: its first control, or the message when it isn't on a question. */
export function firstProblemTarget<T>(root: Found<Message<T>>): T | Message<T> | null {
  const message = root.querySelector('[role="alert"]');
  if (!message) return null;
  return message.closest(FIELD)?.querySelector(CONTROLS) ?? message;
}

/** After a Send that needs fixes: brings the first wrong answer into view and puts focus on it. */
export function focusFirstProblem(root: ParentNode = document) {
  const target = firstProblemTarget<HTMLElement>(root as unknown as Found<Message<HTMLElement>>) as HTMLElement | null;
  if (!target) return;
  // A message can't take focus on its own.
  if (!target.matches(CONTROLS)) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  (target.closest(FIELD) ?? target).scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
}
