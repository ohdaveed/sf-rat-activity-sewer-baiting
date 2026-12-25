import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@project/components/ui/tooltip';
import { cn } from '@project/components/lib/utils';

/**
 * Copies a number someone has to type somewhere else, such as a registration number into the state's site.
 * `name` says what the number is, in lower case: "registration number".
 */
export function CopyNumber({ value, name, className }: { value: string; name: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const Name = name.charAt(0).toUpperCase() + name.slice(1);
  const copy = () => navigator.clipboard.writeText(value).then(
    () => { setCopied(true); toast.success(`${Name} copied.`); },
    () => toast.error('Could not copy. Select the number and copy it.'),
  );
  const Icon = copied ? Check : Copy;
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* 44px to tap. The negative margin keeps the line of text its usual height. */}
          <Button type="button" variant="ghost" size="icon" aria-label={`Copy ${name} ${value}`} className={cn('-my-3 h-11 w-11 shrink-0', className)} onClick={copy}>
            <Icon className="h-4 w-4" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">Copy</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
