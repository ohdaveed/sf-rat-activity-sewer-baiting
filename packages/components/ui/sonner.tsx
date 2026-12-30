import { useTheme } from 'next-themes';
import { Toaster as Sonner } from 'sonner';

const ABOVE_BARS = 'calc(max(var(--toast-clearance, 0px), var(--bottom-nav-h, 0px)) + 16px)';

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      // Messages sit above a Send bar (see hooks/use-toast-clearance) or the bottom nav when a page has one.
      // Sonner uses `mobileOffset` up to 600px and `offset` above that.
      offset={{ bottom: `max(24px, ${ABOVE_BARS})` }}
      mobileOffset={{ bottom: ABOVE_BARS }}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            'group toast group-[.toaster]:min-h-12 group-[.toaster]:rounded group-[.toaster]:border-transparent group-[.toaster]:bg-foreground group-[.toaster]:font-body group-[.toaster]:text-surface group-[.toaster]:shadow-md',
          description: 'group-[.toast]:!text-surface/80',
          actionButton:
            '!min-h-tap !rounded-full !bg-transparent !px-4 !font-label !text-label-md !text-secondary hover:!bg-surface/10',
          cancelButton:
            '!min-h-tap !rounded-full !bg-transparent !text-surface',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
