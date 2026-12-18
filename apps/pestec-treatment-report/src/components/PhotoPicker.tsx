import { useRef, useState } from 'react';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import { Camera, Loader2, X } from 'lucide-react';
import { Button } from '@project/components/ui/button';

export type Photo = { url: string; filename: string };
const MAX_BYTES = 10 * 1024 * 1024;

/** Uploads photos as they are picked; the form saves only the stored links. */
export function PhotoPicker({ photos, onChange, remaining, label = 'Add photo' }: { photos: Photo[]; onChange: (photos: Photo[]) => void; remaining: number; label?: string }) {
  const { upload } = useUpload();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    const chosen = [...files].slice(0, Math.max(0, remaining));
    if (chosen.length < files.length) toast.warning('Up to 10 photos per visit. Extra photos were left out.');
    setBusy(true);
    const added: Photo[] = [];
    for (const file of chosen) {
      if (file.size > MAX_BYTES) { toast.error(`${file.name} is over 10 MB.`); continue; }
      if (!file.type.startsWith('image/') && file.type !== 'application/pdf') { toast.error(`${file.name} is not a photo or PDF.`); continue; }
      try {
        const { url } = await upload(file);
        added.push({ url, filename: file.name || 'photo.jpg' });
      } catch (error) {
        console.error('Photo upload failed', error);
        toast.error(`Could not upload ${file.name}. Check your signal and try again.`);
      }
    }
    if (added.length) onChange([...photos, ...added]);
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  return (
    <div className="space-y-2">
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {photos.map((photo, index) => (
            <li key={`${photo.url}-${index}`} className="flex max-w-full items-center gap-1 rounded-lg border bg-muted/40 py-1 pl-3 pr-1 text-sm">
              <span className="truncate">{photo.filename}</span>
              <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={`Remove ${photo.filename}`} onClick={() => onChange(photos.filter((_, i) => i !== index))}><X className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={event => void pick(event.target.files)} tabIndex={-1} aria-hidden />
      <Button type="button" variant="outline" className="h-11" disabled={busy || remaining <= 0} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Camera className="mr-2 h-4 w-4" />}
        {busy ? 'Uploading…' : remaining <= 0 ? 'Photo limit reached' : label}
      </Button>
    </div>
  );
}
