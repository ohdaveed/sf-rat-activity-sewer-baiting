import { useRef, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { useUpload } from 'zitejs/upload';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@project/components/ui/dialog';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { afterSignChange, canEditActivity, hasMosquitoes, missingEditedSigns, type ReviewSpot } from '../lib/activity-groups';
import { ACTIVITY_SIGNS, type ActivitySign } from '../lib/case-file-logic';
import { editLoggedActivity } from '../lib/locations.functions';
import { signsMissingLevel, type SignLevelMap } from '../lib/sign-levels';
import { CorrectionHistory } from './CorrectionHistory';
import { EditPencil } from './EditPencil';
import { Field, FieldError, fieldInputClass, fieldTextareaClass, focusProblem } from './field-controls';
import { SignLevelList } from './SignLevelList';

const MAX_PHOTOS = 10;

/**
 * One line of logged activity, with a pencil at its right for whoever may edit it, and what was edited before under it.
 * The history stays once the activity is on a request.
 */
export function LoggedActivityEdits({ spot, user, children }: { spot: ReviewSpot; user: { id: string; isSupervisor: boolean }; children: ReactNode }) {
  const editable = canEditActivity(spot, user);
  return (
    <>
      <div className="flex items-start gap-sm">
        <div className="min-w-0 flex-1">{children}</div>
        {editable && <LoggedActivityDialog spot={spot} />}
      </div>
      <CorrectionHistory items={spot.edits} />
    </>
  );
}

function LoggedActivityDialog({ spot }: { spot: ReviewSpot }) {
  const [open, setOpen] = useState(false);
  const found = [spot.pests.join(', '), spot.signs.join(', ')].filter(Boolean).join(': ').toLowerCase() || 'activity';
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {/* Pulled up so the pencil is level with the first line of text. */}
        <EditPencil className="-mr-3.5 -mt-3.5" tip="Edit activity" label={`Edit ${found}, ${spot.location}`} />
      </DialogTrigger>
      <DialogContent form className="max-h-[90dvh] overflow-y-auto">
        <EditForm spot={spot} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Mounted when the dialog opens, so it always starts from the saved answers. */
function EditForm({ spot, onDone }: { spot: ReviewSpot; onDone: () => void }) {
  const queryClient = useQueryClient();
  const { upload, isUploading } = useUpload();
  const [signs, setSigns] = useState<ActivitySign[]>(() => ACTIVITY_SIGNS.filter(sign => spot.signs.includes(sign)));
  const [signLevels, setSignLevels] = useState<SignLevelMap>(spot.signLevels);
  const [exactSpot, setExactSpot] = useState(spot.exactSpot);
  const [details, setDetails] = useState(spot.details);
  const [photos, setPhotos] = useState(spot.photos);
  // Kept from when the form opened. The page refreshes behind it, and saving must not pass for having seen someone else's change.
  const [seen] = useState(spot.edits.length);
  const [showMissing, setShowMissing] = useState(false);
  const [signProblem, setSignProblem] = useState('');
  const [photoProblem, setPhotoProblem] = useState('');
  const [error, setError] = useState('');
  const signsBox = useRef<HTMLDivElement>(null);
  const mosquitoes = hasMosquitoes(spot);
  const id = (name: string) => `${name}-${spot.id}`;

  const save = useMutation({
    mutationFn: () => editLoggedActivity({ data: { activityId: spot.id, seen, signs, signLevels, exactSpot, details, photos } }),
    onSuccess: async () => {
      toast.success('Activity updated.');
      await Promise.all(['locations', 'review', 'activityMap', 'complaints'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
      onDone();
    },
    onError: failure => setError(failure instanceof Error ? failure.message : 'Could not save this activity. Try again.'),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (save.isPending || isUploading) return;
    setError('');
    const after = afterSignChange(spot, signs);
    if (missingEditedSigns({ noActivityObserved: spot.noActivity, groupKey: spot.groupKey, pests: spot.pests, signs: spot.signs, otherActivity: spot.otherActivity }, { pests: after.pests, signs })) {
      setShowMissing(false);
      setSignProblem('Choose at least one sign.');
      focusProblem(signsBox.current);
      return;
    }
    const missing = signsMissingLevel(signs, signLevels);
    setShowMissing(missing.length > 0);
    setSignProblem(missing.length ? `Choose Low, Moderate or High for: ${missing.join(', ')}.` : '');
    if (missing.length) focusProblem(signsBox.current);
    else save.mutate();
  };

  const addPhotos = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    // Lets the same photo be picked again after it was removed.
    input.value = '';
    const chosen = files.slice(0, MAX_PHOTOS - photos.length);
    if (chosen.length < files.length) toast.info(`Up to ${MAX_PHOTOS} photos for each activity.`);
    setPhotoProblem('');
    try {
      const added = await Promise.all(chosen.map(async file => ({ url: (await upload(file)).url, filename: file.name })));
      setPhotos(current => [...current, ...added]);
    } catch (failure) { setPhotoProblem(failure instanceof Error ? failure.message : 'The photo didn’t upload. Try again.'); }
  };

  return (
    <form className="min-w-0 space-y-4" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>Edit activity</DialogTitle>
        <DialogDescription>{spot.location}. The old answers stay in the record, with your name and the time.</DialogDescription>
      </DialogHeader>
      <div ref={signsBox} role="group" aria-label="Signs of rats" aria-describedby={signProblem && !showMissing ? id('signs-error') : undefined} className="space-y-1.5">
        <p className="text-sm font-semibold">Signs of rats</p>
        <SignLevelList options={ACTIVITY_SIGNS} signs={signs} levels={signLevels} onChange={(next, levels) => { setSigns(next); setSignLevels(levels); setSignProblem(''); }} showMissing={showMissing} />
        {/* A sign with no level says so itself. */}
        {signProblem && !showMissing && <FieldError id={id('signs-error')}>{signProblem}</FieldError>}
      </div>
      {mosquitoes
        ? <p className="text-sm text-muted-foreground">To change where exactly, edit its report in the <span className="font-medium text-foreground">PUR Log</span>.</p>
        : <Field label="Where exactly?" htmlFor={id('exact')} hint="Pestec sees this. Example: NW corner, in front of the bus stop."><Input id={id('exact')} className={fieldInputClass} maxLength={320} value={exactSpot} onChange={event => setExactSpot(event.target.value)} /></Field>}
      <Field label="Staff note (Pestec doesn’t see this)" htmlFor={id('note')}><Textarea id={id('note')} rows={3} className={fieldTextareaClass} maxLength={10_000} value={details} onChange={event => setDetails(event.target.value)} /></Field>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">Photos ({photos.length} of {MAX_PHOTOS})</p>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium focus-within:ring-2 focus-within:ring-ring hover:bg-muted">
            {isUploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
            {isUploading ? 'Uploading…' : 'Add photos'}
            <input type="file" accept="image/*" multiple className="sr-only" disabled={isUploading || photos.length >= MAX_PHOTOS} onChange={event => void addPhotos(event.target)} />
          </label>
        </div>
        {photoProblem && <FieldError>{photoProblem}</FieldError>}
        {photos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2">
            {photos.map(photo => (
              <li key={photo.url} className="relative overflow-hidden rounded-lg border bg-muted/40">
                <img src={photo.url} alt={photo.filename} className="h-24 w-full object-cover" />
                <button type="button" aria-label={`Remove photo ${photo.filename}`} onClick={() => setPhotos(current => current.filter(item => item.url !== photo.url))} className="absolute right-0 top-0 grid h-11 w-11 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <span className="grid h-7 w-7 place-items-center rounded-full border bg-background shadow-sm"><X className="h-4 w-4" aria-hidden="true" /></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      <DialogFooter>
        <Button type="button" variant="ghost" className="h-11" onClick={onDone}>Cancel</Button>
        <Button type="submit" className="h-11" disabled={save.isPending || isUploading}>{save.isPending ? 'Saving…' : 'Save changes'}</Button>
      </DialogFooter>
    </form>
  );
}
