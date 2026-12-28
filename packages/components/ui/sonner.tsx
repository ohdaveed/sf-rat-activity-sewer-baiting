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
            'group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg',
          description: 'group-[.toast]:text-muted-foreground',
          actionButton:
            'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
          cancelButton:
            'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
