import { Switch } from '@project/components/ui/switch';
import { cn } from '@project/components/lib/utils';

/** The switch that hides records named DEMO or TEST. Show it only while such records exist. */
export function HideDemoSwitch({ id = 'hide-demo', checked, onChange, count, className }: { id?: string; checked: boolean; onChange: (hide: boolean) => void; count: number; className?: string }) {
  return (
    <div className={cn('flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-sm', className)}>
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
        <Switch id={id} checked={checked} onCheckedChange={onChange} />
        Hide demo and test records
      </label>
      <p className="text-muted-foreground" aria-live="polite">{checked ? `${count} hidden` : `${count} named DEMO or TEST`}</p>
    </div>
  );
}
