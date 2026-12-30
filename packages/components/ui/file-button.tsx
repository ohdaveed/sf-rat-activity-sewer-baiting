import * as React from 'react';
import { Upload } from 'lucide-react';

import { cn } from '../lib/utils';
import { buttonVariants } from './button';
import { Spinner } from './spinner';

/** Opens the phone's camera or files. It looks and presses like an outline button, and shows the same focus ring. */
export function FileButton({ children, busy = false, disabled, className, onFiles, ...props }: {
  /** Uploading now. Say so in `children` too. */
  busy?: boolean;
  onFiles: (files: FileList | null) => void;
} & Omit<React.ComponentProps<'input'>, 'type' | 'onChange' | 'ref'>) {
  const off = disabled || busy;
  return (
    <label className={cn(buttonVariants({ variant: 'outline' }), 'w-fit cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2', off && 'pointer-events-none opacity-50', className)}>
      {busy ? <Spinner /> : <Upload aria-hidden="true" />}
      {children}
      {/* Cleared after each pick, so the same file can be chosen again. */}
      <input type="file" className="sr-only" disabled={off} onChange={event => { onFiles(event.target.files); event.target.value = ''; }} {...props} />
    </label>
  );
}
