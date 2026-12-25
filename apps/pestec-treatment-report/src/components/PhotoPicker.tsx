import { useEffect, useRef, useState } from 'react';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import { Camera, FileText, Loader2, RotateCw, X } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { showsAsPicture } from '../lib/photos';

export type Photo = { url: string; filename: string };
/** Photos picked but not stored yet. Send waits for these. */
export type PhotoStatus = { uploading: number; failed: number };
/** `preview` is the photo as held by the phone, shown while it uploads and after. */
type Pending = { id: string; file: File; failed: boolean; preview?: string };

const MAX_BYTES = 10 * 1024 * 1024;
const UPLOAD_TIMEOUT_MS = 120_000;

type Props = {
  photos: Photo[];
  remaining: number;
  onAdd: (photo: Photo) => void;
  onRemove: (index: number) => void;
  /** Null once the picker is gone. */
  onStatus: (status: PhotoStatus | null) => void;
};

/** Uploads photos as they are picked, one at a time. A photo that can't upload stays listed with a Retry button. */
export function PhotoPicker({ photos, remaining, onAdd, onRemove, onStatus }: Props) {
  const { upload } = useUpload();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const latest = useRef({ onAdd, onStatus });
  latest.current = { onAdd, onStatus };
  /** Stops waiting for a photo that was removed. */
  const cancels = useRef(new Map<string, () => void>());
  const queue = useRef(Promise.resolve());
  const alive = useRef(true);
  /** The phone's own copy of each photo added here, by its stored address. A weak signal can't blank the picture. */
  const previews = useRef(new Map<string, string>());
  /** Every picture made here, so each one is let go when its photo is removed or the picker closes. */
  const made = useRef(new Set<string>());
  const preview = (file: File) => {
    if (!showsAsPicture(file.name, file.type)) return undefined;
    const picture = URL.createObjectURL(file);
    made.current.add(picture);
    return picture;
  };
  const forget = (picture?: string) => {
    if (!picture) return;
    URL.revokeObjectURL(picture);
    made.current.delete(picture);
  };

  const failed = pending.filter(item => item.failed).length;
  const uploading = pending.length - failed;
  useEffect(() => latest.current.onStatus({ uploading, failed }), [uploading, failed]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const cancel of cancels.current.values()) cancel();
      for (const picture of [...made.current]) forget(picture);
      previews.current.clear();
      latest.current.onStatus(null);
    };
  }, []);

  const start = (item: Pending) => {
    let stop = () => {};
    const stopped = new Promise<never>((_, reject) => { stop = () => reject(new Error('Stopped waiting for the upload')); });
    stopped.catch(() => { /* handled in the race below */ });
    let removed = false;
    cancels.current.set(item.id, () => { removed = true; stop(); });
    queue.current = queue.current.then(async () => {
      if (removed || !alive.current) return;
      const timer = setTimeout(stop, UPLOAD_TIMEOUT_MS);
      try {
        const { url } = await Promise.race([upload(item.file), stopped]);
        if (removed || !alive.current) return;
        if (item.preview) previews.current.set(url, item.preview);
        latest.current.onAdd({ url, filename: item.file.name.slice(-200) || 'photo.jpg' });
        setPending(current => current.filter(other => other.id !== item.id));
      } catch (error) {
        if (removed || !alive.current) return;
        console.error('Photo upload failed', error);
        setPending(current => current.map(other => (other.id === item.id ? { ...other, failed: true } : other)));
        toast.error(`Could not upload ${item.file.name}. Check your signal, then tap Try again.`);
      } finally {
        clearTimeout(timer);
      }
    });
  };

  const pick = (files: FileList | null) => {
    if (!files?.length) return;
    const chosen = [...files].slice(0, Math.max(0, remaining));
    if (chosen.length < files.length) toast.warning('Up to 10 photos per visit. Extra photos were left out.');
    const items = chosen.flatMap(file => {
      if (file.size > MAX_BYTES) { toast.error(`${file.name} is over 10 MB.`); return []; }
      if (!file.type.startsWith('image/') && file.type !== 'application/pdf') { toast.error(`${file.name} is not a photo or PDF.`); return []; }
      return [{ id: crypto.randomUUID(), file, failed: false, preview: preview(file) }];
    });
    setPending(current => [...current, ...items]);
    items.forEach(start);
    if (input.current) input.current.value = '';
  };
  const retry = (item: Pending) => {
    setPending(current => current.map(other => (other.id === item.id ? { ...other, failed: false } : other)));
    start(item);
  };
  const drop = (item: Pending) => {
    cancels.current.get(item.id)?.();
    forget(item.preview);
    setPending(current => current.filter(other => other.id !== item.id));
  };
  const remove = (photo: Photo, index: number) => {
    forget(previews.current.get(photo.url));
    previews.current.delete(photo.url);
    onRemove(index);
  };

  return (
    <div className="space-y-2">
      {photos.length + pending.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {photos.map((photo, index) => (
            <li key={`${photo.url}-${index}`} className="flex max-w-full items-center gap-1 rounded-lg border bg-muted/40 p-1 text-sm">
              <PhotoLabel name={photo.filename} src={showsAsPicture(photo.filename) ? previews.current.get(photo.url) ?? photo.url : undefined} />
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Remove ${photo.filename}`} onClick={() => remove(photo, index)}><X className="h-4 w-4" /></Button>
            </li>
          ))}
          {pending.map(item => (
            <li key={item.id} data-photo-failed={item.failed || undefined} className={`flex max-w-full items-center gap-1 rounded-lg border p-1 text-sm ${item.failed ? 'border-destructive bg-destructive/5' : 'bg-muted/40'}`}>
              <PhotoLabel name={item.file.name} src={item.preview} busy={!item.failed} note={item.failed ? 'Not uploaded' : 'Uploading…'} failed={item.failed} />
              {item.failed && <Button type="button" variant="outline" className="h-11 shrink-0" aria-label={`Try ${item.file.name} again`} onClick={() => retry(item)}><RotateCw className="mr-1.5 h-4 w-4" />Try again</Button>}
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Remove ${item.file.name}`} onClick={() => drop(item)}><X className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={event => pick(event.target.files)} tabIndex={-1} aria-hidden />
      <Button type="button" variant="outline" className="h-11" disabled={remaining <= 0} onClick={() => input.current?.click()}>
        <Camera className="mr-2 h-4 w-4" />{remaining <= 0 ? 'Photo limit reached' : 'Add photo'}
      </Button>
    </div>
  );
}

/**
 * A small picture of the photo, so the technician can see it is the right one. The file name is still read out.
 * A PDF, or a picture the phone can't show, keeps its name on screen.
 */
function PhotoLabel({ name, src, note, busy, failed }: { name: string; src?: string; note?: string; busy?: boolean; failed?: boolean }) {
  const [broken, setBroken] = useState(false);
  const picture = Boolean(src) && !broken;
  return (
    <>
      <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
        {picture
          ? <img src={src} alt="" decoding="async" referrerPolicy="no-referrer" className={`h-full w-full object-cover ${busy ? 'opacity-60' : ''}`} onError={() => setBroken(true)} />
          : <FileText className="h-5 w-5 text-muted-foreground" aria-hidden="true" />}
        {busy && <Loader2 className="absolute h-5 w-5 animate-spin text-foreground" aria-hidden="true" />}
      </span>
      <span className={`min-w-0 ${picture && !note ? 'sr-only' : 'pr-1'}`}>
        <span className={picture ? 'sr-only' : 'block truncate'}>{name}</span>
        {note && <span className={`block text-xs ${failed ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>{note}</span>}
      </span>
    </>
  );
}
