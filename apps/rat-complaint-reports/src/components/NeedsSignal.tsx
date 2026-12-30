import { useEffect } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import { WifiOff } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';

/** Shown in place of a page that couldn't load without signal. It loads by itself when signal returns. */
export function NeedsSignal() {
  const router = useRouter();
  useEffect(() => {
    const retry = () => void router.invalidate();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [router]);

  return (
    <Card role="alert" className="mx-auto max-w-xl p-8 text-center">
      <WifiOff className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="mt-3 font-headline text-headline-md tracking-tight sm:text-headline-lg">This page needs a signal</h1>
      <p className="mt-1 text-sm text-muted-foreground">You can still log activity. Anything you saved is still on this device.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Button asChild className="h-11"><Link to="/log">Log activity</Link></Button>
        <Button variant="outline" className="h-11" onClick={() => void router.invalidate()}>Try again</Button>
      </div>
    </Card>
  );
}
