import { Children, Fragment, cloneElement, createContext, isValidElement, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';

/** What a question's hint and error say, for the control that answers it. */
export type FieldDescription = { 'aria-describedby'?: string; 'aria-invalid'?: true; 'aria-required'?: true };

/** Lets a group of choices inside a Field point to that Field's hint and error. */
export const FieldDescriptionContext = createContext<FieldDescription>({});

/** The control with this ID gets the description. Only plain markup is searched, not the inside of other components. */
export function describeControl(children: ReactNode, id: string | undefined, description: FieldDescription): ReactNode {
  if (!id) return children;
  return Children.map(children, child => {
    if (!isValidElement(child)) return child;
    const element = child as ReactElement<FieldDescription & { id?: string; children?: ReactNode }>;
    if (element.props.id === id) return cloneElement(element, description);
    if ((typeof element.type === 'string' || element.type === Fragment) && element.props.children !== undefined) {
      return cloneElement(element, undefined, describeControl(element.props.children, id, description));
    }
    return child;
  });
}

/** Which choice an arrow key moves to, going around at the ends. Null for any other key. */
export function radioTarget(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'ArrowDown' || key === 'ArrowRight') return (current + 1) % count;
  if (key === 'ArrowUp' || key === 'ArrowLeft') return (current - 1 + count) % count;
  return null;
}

/** For `onKeyDown` on a radiogroup of buttons: arrow keys move the choice, like native radio buttons. */
export function moveRadioChoice(event: KeyboardEvent<HTMLElement>) {
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not([disabled])')];
  const current = radios.indexOf(event.target as HTMLElement);
  const next = current < 0 ? null : radioTarget(event.key, current, radios.length);
  if (next === null || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  radios[next].focus();
  radios[next].click();
}

/** A group is one stop for the Tab key: the picked choice, or the first when nothing is picked. */
export const radioTabIndex = (options: readonly unknown[], value: unknown, index: number): 0 | -1 =>
  (options.includes(value) ? options[index] === value : index === 0) ? 0 : -1;
