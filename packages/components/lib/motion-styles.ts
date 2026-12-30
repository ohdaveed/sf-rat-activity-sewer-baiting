// How surfaces come and go: Material 3's standard set, slow in and quicker out. The values are in each app's tailwind.config.ts.

/** Dialogs and other surfaces that cover the page. */
export const surfaceMotion =
  'data-[state=open]:animate-in data-[state=open]:duration-surface-enter data-[state=open]:ease-surface-enter data-[state=closed]:animate-out data-[state=closed]:duration-surface-exit data-[state=closed]:ease-surface-exit data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0';

/** Menus, pickers and pop-ups. They are small, so they move faster than a dialog. */
export const menuMotion =
  'duration-150 data-[state=open]:animate-in data-[state=open]:ease-surface-enter data-[state=closed]:animate-out data-[state=closed]:ease-surface-exit data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95';
