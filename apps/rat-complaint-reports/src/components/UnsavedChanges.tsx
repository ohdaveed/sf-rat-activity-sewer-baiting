import { useCallback, useRef, useState } from 'react';
import { useBlocker } from '@tanstack/react-router';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@project/components/ui/alert-dialog';

const YOUR_CHANGES = { title: 'Discard your changes?', description: 'They haven’t been saved. What you changed will be lost.', keep: 'Keep editing', leave: 'Discard' };

/**
 * Asks before a form with unsaved changes is left: by its own Cancel button, a link, the menu or the Back button.
 * Closing or reloading the tab gets the browser's own question.
 *
 * Put `dialog` on the page, use `cancel` for the form's Cancel and Back buttons, and call `saved` once the save has
 * gone through, before leaving.
 */
export function useUnsavedChanges(changed: boolean, onCancel: () => void, question = YOUR_CHANGES) {
  const [cancelling, setCancelling] = useState(false);
  const unsaved = useRef(changed);
  const done = useRef(false);
  unsaved.current = changed && !done.current;

  const blocker = useBlocker({
    // A change of #hash or search on the same page keeps the form, so it isn't leaving.
    shouldBlockFn: useCallback(({ current, next }: { current: { pathname: string }; next: { pathname: string } }) => unsaved.current && next.pathname !== current.pathname, []),
    enableBeforeUnload: useCallback(() => unsaved.current, []),
    withResolver: true,
  });

  const saved = () => {
    done.current = true;
    unsaved.current = false;
  };
  const cancel = () => (unsaved.current ? setCancelling(true) : onCancel());
  const keepEditing = () => {
    setCancelling(false);
    blocker.reset?.();
  };
  const discard = () => {
    saved();
    if (blocker.status === 'blocked') blocker.proceed();
    else onCancel();
  };

  const dialog = (
    <AlertDialog open={cancelling || blocker.status === 'blocked'} onOpenChange={open => { if (!open) keepEditing(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-headline text-headline-sm">{question.title}</AlertDialogTitle>
          <AlertDialogDescription className="font-body text-body-sm">{question.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-tap rounded font-label text-label-md">{question.keep}</AlertDialogCancel>
          <AlertDialogAction className="min-h-tap rounded font-label text-label-md" onClick={discard}>{question.leave}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { cancel, saved, dialog };
}
