import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { TextField } from '@project/components/ui/text-field';
import { PlainTooltip } from './PlainTooltip';

/** Says what is wrong with a staff address, or nothing. */
export const staffAddressProblem = (email: string) => (/^[^@\s]+@sfdph\.org$/.test(email) ? '' : 'Use an @sfdph.org address.');

/**
 * The button that adds an address. The email box shows only after a tap, and goes away once the address is saved.
 * With `replaces`, the list holds one address, so a new one asks before it takes over.
 */
export function AddAddress({ id, name, label, hint, problem, save, saved, replaces }: {
  id: string;
  /** The button's full name, such as "Add to Mosquito alerts". On the screen it says Add or Change. */
  name: string;
  label: string;
  hint?: string;
  problem: (email: string) => string;
  save: (email: string) => Promise<unknown>;
  /** The message once it is saved. */
  saved: string;
  replaces?: string;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const value = email.trim().toLowerCase();
  const close = () => {
    setOpen(false);
    setEmail('');
    setError('');
    returning.current = true;
  };
  // The box is gone, so focus goes back to the button it came from.
  useEffect(() => {
    if (open || !returning.current) return;
    returning.current = false;
    trigger.current?.focus();
  }, [open]);
  const add = useMutation({
    mutationFn: () => save(value),
    onSuccess: () => { close(); toast.success(saved); },
    // Under the box and not in a pop-up, so it is still there while the address is fixed.
    onError: failure => setError(failure instanceof Error ? failure.message : 'Could not save the address. Try again.'),
  });
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (add.isPending) return;
    const wrong = problem(value);
    setError(wrong);
    if (wrong) field.current?.focus();
    else if (replaces && replaces.toLowerCase() !== value) setConfirming(true);
    else add.mutate();
  };
  if (!open) {
    return (
      <Button ref={trigger} type="button" variant="outline" className="min-h-tap font-label text-label-md" aria-label={name} onClick={() => setOpen(true)}>
        {replaces ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}{replaces ? 'Change' : 'Add'}
      </Button>
    );
  }
  return (
    <form onSubmit={submit} noValidate aria-label={name} className="w-full space-y-md">
      <TextField label={label} htmlFor={id} hint={hint} error={error} className="max-w-md">
        <Input ref={field} autoFocus id={id} type="email" autoComplete="off" className="min-h-tap rounded bg-surface font-body text-body-md sm:text-body-sm" value={email} onChange={event => { setEmail(event.target.value); setError(''); }} />
      </TextField>
      <div className="flex flex-wrap gap-sm">
        <Button type="submit" className="min-h-tap font-label text-label-md" disabled={add.isPending}>{add.isPending ? 'Saving…' : 'Save address'}</Button>
        <Button type="button" variant="ghost" className="min-h-tap font-label text-label-md" disabled={add.isPending} onClick={close}>Cancel</Button>
      </div>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent onCloseAutoFocus={event => { event.preventDefault(); field.current?.focus(); }}>
          <AlertDialogHeader><AlertDialogTitle>Replace this address?</AlertDialogTitle><AlertDialogDescription className="break-words">{value} takes over from {replaces}, which stops getting these emails.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep address</AlertDialogCancel><AlertDialogAction onClick={() => add.mutate()}>Replace address</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

/** The bin beside an address. It asks first. `what` is "recipient", "address" or "supervisor". */
export function RemoveAddress({ email, what, pending, onRemove, children }: { email: string; what: string; pending: boolean; onRemove: () => void; children: ReactNode }) {
  return (
    <AlertDialog>
      <PlainTooltip label={`Remove ${what}`}>
        <AlertDialogTrigger asChild><Button variant="ghost" size="icon" className="shrink-0" aria-label={`Remove ${email}`} disabled={pending}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button></AlertDialogTrigger>
      </PlainTooltip>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Remove this {what}?</AlertDialogTitle><AlertDialogDescription className="break-words">{children}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Keep {what}</AlertDialogCancel><AlertDialogAction onClick={onRemove}>Remove {what}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
