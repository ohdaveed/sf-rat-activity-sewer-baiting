import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@project/components/lib/utils';
import { Button, type ButtonProps } from '@project/components/ui/button';

/** Copies text to paste somewhere else. `done` is the message once it is copied. */
export function CopyButton({ text, done, children, variant = 'ghost', className, ...props }: { text: () => string; done: string } & Omit<ButtonProps, 'onClick' | 'type'>) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied(true);
      toast.success(done);
    } catch {
      toast.error('Could not copy. Try again.');
    }
  };
  const Icon = copied ? Check : Copy;
  return <Button type="button" variant={variant} onClick={() => void copy()} className={cn('font-label text-label-md', className)} {...props}><Icon className="mr-1 h-4 w-4 shrink-0" aria-hidden="true" />{children}</Button>;
}
