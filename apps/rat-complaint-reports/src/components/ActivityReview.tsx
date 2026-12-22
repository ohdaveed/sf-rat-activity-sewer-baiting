import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, ChevronDown, Loader2, Lock, Map as MapIcon, MapPin, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Checkbox } from '@project/components/ui/checkbox';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { groupSpots, mergeSpots, splitByLocation, type MergedActivity, type ReviewGroup, type ReviewSpot } from '../lib/activity-groups';
import { listActivityToReview, sendRequestFromActivity } from '../lib/activity-review.functions';
import { checkDuplicateBaitingRequests } from '../lib/baiting.functions';
import { formatDay } from '../lib/dates';
import { activityLevelBadgeClass } from '../lib/map-pins';
import { getMyAccess, listPestecRecipients } from '../lib/reports.functions';
import { SIGN_LEVELS, signLabels, type SignLevel } from '../lib/sign-levels';
import { LocationPicker } from './LocationPicker';
import { ChoiceChips, Field, fieldInputClass, fieldTextareaClass } from './field-controls';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const dateTime = (iso: string) => (iso
  ? new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
  : 'Time not recorded');
const spotSigns = (spot: ReviewSpot) => [...spot.pests, ...signLabels(spot.signs, spot.signLevels)].join(', ') || 'No sign recorded';

type Place = { location: string; crossStreet: string; zipCode: string; latitude: number | null; longitude: number | null };
type Edits = Partial<{ foodAndGarbageSources: string; harborageSitesObserved: string; treeWells: string; catchBasins: string; additionalInformation: string; level: SignLevel; photoUrls: string[] }>;
type DraftRequest = {
  key: string;
  spots: ReviewSpot[];
  nearbyIds: string[];
  included: string[];
  place: Place;
  edits: Edits;
  status: 'draft' | 'sending' | 'done';
  error: string;
  result?: { id: string; requestNumber: string; sent: boolean; deliveryReason: string };
};

function draftsFor(selectedIds: string[], spots: ReviewSpot[], anchorId?: string): DraftRequest[] {
  const byId = new Map(spots.map(spot => [spot.id, spot]));
  const pick = (ids: string[]) => ids.flatMap(id => byId.get(id) ?? []);
  return splitByLocation(selectedIds, spots, anchorId).map(split => {
    const anchor = byId.get(split.anchorId)!;
    return {
      key: crypto.randomUUID(),
      spots: pick([...split.spotIds, ...split.nearbyIds]),
      nearbyIds: split.nearbyIds,
      included: [...split.spotIds, ...split.nearbyIds],
      place: { location: anchor.location, crossStreet: anchor.crossStreet, zipCode: anchor.zipCode, latitude: anchor.latitude, longitude: anchor.longitude },
      edits: {},
      status: 'draft',
      error: '',
    };
  });
}

/** What the request will say: the activity's own details, with the supervisor's edits on top. */
function requestDetails(draft: DraftRequest) {
  const merged = mergeSpots(draft.spots.filter(spot => draft.included.includes(spot.id)));
  const { edits } = draft;
  const text = (value: number | null) => (value === null ? '' : String(value));
  return {
    merged,
    food: edits.foodAndGarbageSources ?? merged.foodAndGarbageSources,
    harborage: edits.harborageSitesObserved ?? merged.harborageSitesObserved,
    treeWells: edits.treeWells ?? text(merged.treeWellsWithActivity),
    catchBasins: edits.catchBasins ?? text(merged.catchBasinsWithActivity),
    photoUrls: (edits.photoUrls ?? merged.photos.slice(0, 3).map(photo => photo.url)).filter(url => merged.photos.some(photo => photo.url === url)),
  };
}

const isCount = (value: string) => value.trim() === '' || /^\d{1,3}$/.test(value.trim());
function draftProblem(draft: DraftRequest): string {
  const details = requestDetails(draft);
  if (!draft.included.length) return 'Include at least one pin, or leave this request out.';
  if (!draft.place.location.trim()) return 'Enter the sewer location.';
  if (draft.place.latitude === null || draft.place.longitude === null) return 'Place the sewer pin on the map.';
  if (!isCount(details.treeWells) || !isCount(details.catchBasins)) return 'Counts must be whole numbers.';
  return '';
}

/** Supervisors review logged activity here and send it to Pestec (spec 4.7). */
export function ActivityReview({ areaId }: { areaId?: string }) {
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  const review = useQuery({ queryKey: ['review', 'activity'], queryFn: () => listActivityToReview(), enabled: access.data?.isSupervisor === true });
  const [selected, setSelected] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<DraftRequest[] | null>(null);
  const [openedArea, setOpenedArea] = useState('');

  const spots = useMemo(() => review.data ?? [], [review.data]);
  const unsent = useMemo(() => spots.filter(spot => spot.state === 'unsent'), [spots]);
  const waiting = useMemo(() => groupSpots(unsent), [unsent]);
  const onRequest = useMemo(() => {
    const requests = new Map<string, ReviewSpot[]>();
    for (const spot of spots) if (spot.state === 'in_request') requests.set(spot.requestId, [...(requests.get(spot.requestId) ?? []), spot]);
    return [...requests.entries()];
  }, [spots]);

  // Coming from a pin on the map: go straight to the request for that location.
  useEffect(() => {
    if (!areaId || areaId === openedArea || !review.data) return;
    setOpenedArea(areaId);
    if (unsent.some(spot => spot.id === areaId)) setDrafts(draftsFor([areaId], unsent, areaId));
    else toast.info('That activity is already on a baiting request.');
  }, [areaId, openedArea, review.data, unsent]);

  if (access.isPending || (access.data?.isSupervisor && review.isPending)) {
    return <div className="mx-auto max-w-3xl animate-pulse space-y-4" aria-label="Loading activity"><div className="h-10 w-64 rounded bg-muted" /><div className="h-40 rounded-lg bg-muted" /><div className="h-40 rounded-lg bg-muted" /></div>;
  }
  if (access.isSuccess && !access.data.isSupervisor) {
    return (
      <p className="mx-auto flex max-w-3xl items-start gap-3 rounded-lg border bg-card p-5 text-sm">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        Only supervisors review activity and send baiting requests. Ask a supervisor to add you in Settings.
      </p>
    );
  }
  if (access.isError || review.isError) {
    return (
      <div className="mx-auto max-w-3xl rounded-lg border bg-card p-6 text-center">
        <p className="font-semibold">Could not load the activity.</p>
        <Button variant="outline" className="mt-4 h-11" onClick={() => { void access.refetch(); void review.refetch(); }}>Try again</Button>
      </div>
    );
  }

  if (drafts) return <RequestDrafts drafts={drafts} setDrafts={setDrafts} onBack={() => { setDrafts(null); setSelected([]); }} />;

  const toggle = (key: string) => setSelected(current => (current.includes(key) ? current.filter(item => item !== key) : [...current, key]));
  const chosen = waiting.filter(group => selected.includes(group.key));
  const chosenIds = chosen.flatMap(group => group.spots.map(spot => spot.id));

  return (
    <div className="mx-auto w-full max-w-3xl pb-28">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Review activity</h1>
          <p className="mt-1 text-sm text-muted-foreground">Tick one or more groups. Activity within 500 feet is combined into one baiting request.</p>
        </div>
        <Button asChild variant="outline" className="h-11"><Link to="/map"><MapIcon className="mr-2 h-4 w-4" aria-hidden="true" />Map</Link></Button>
      </header>

      {waiting.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">No activity is waiting for review.</p>
      ) : (
        <ul className="space-y-3">
          {waiting.map(group => <GroupCard key={group.key} group={group} checked={selected.includes(group.key)} onToggle={() => toggle(group.key)} />)}
        </ul>
      )}

      {onRequest.length > 0 && (
        <section className="mt-8" aria-labelledby="unsent-requests">
          <h2 id="unsent-requests" className="mb-2 text-base font-semibold">Requests not sent yet</h2>
          <ul className="divide-y rounded-lg border bg-card">
            {onRequest.map(([requestId, items]) => (
              <li key={requestId}>
                <Link to="/baiting-requests/$id" params={{ id: requestId }} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-muted/60">
                  <span className="min-w-0 truncate"><span className="font-medium text-link underline underline-offset-2">{items[0]?.requestNumber || 'Baiting request'}</span> · {items[0]?.location}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{plural(items.length, 'pin')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {chosen.length > 0 && (
        <div className="fixed inset-x-0 bottom-[var(--bottom-nav-h,0px)] z-30 border-t bg-card px-4 py-3">
          <div className="mx-auto max-w-3xl">
            <Button className="h-12 w-full text-base" onClick={() => { setDrafts(draftsFor(chosenIds, unsent)); window.scrollTo({ top: 0 }); }}>
              Add to queue ({plural(splitByLocation(chosenIds, unsent).length, 'request')})
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function GroupCard({ group, checked, onToggle }: { group: ReviewGroup; checked: boolean; onToggle: () => void }) {
  const id = `group-${group.key}`;
  return (
    <li className={`rounded-lg border bg-card ${checked ? 'border-primary' : ''}`}>
      <label htmlFor={id} className="flex min-h-14 cursor-pointer items-start gap-3 p-4">
        <Checkbox id={id} checked={checked} onCheckedChange={onToggle} className="mt-0.5 h-6 w-6 rounded-md" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{dateTime(group.loggedAt)}</span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {[group.technicianName, plural(group.spots.length, 'pin'), group.complaintNumbers.length ? `Complaint ${group.complaintNumbers.join(', ')}` : ''].filter(Boolean).join(' · ')}
          </span>
        </span>
        {group.level && <Badge className={activityLevelBadgeClass(group.level)}>{group.level}</Badge>}
      </label>
      <ul className="divide-y border-t">
        {group.spots.map(spot => <SpotRow key={spot.id} spot={spot} />)}
      </ul>
    </li>
  );
}

function SpotRow({ spot }: { spot: ReviewSpot }) {
  return (
    <li className="px-4 py-2.5 text-sm">
      <p className="break-words font-medium">{spot.location}{spot.crossStreet ? <span className="font-normal text-muted-foreground"> near {spot.crossStreet}</span> : null}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{[spotSigns(spot), spot.photos.length ? plural(spot.photos.length, 'photo') : ''].filter(Boolean).join(' · ')}</p>
      {spot.details && <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">Staff note: {spot.details}</p>}
    </li>
  );
}

function RequestDrafts({ drafts, setDrafts, onBack }: { drafts: DraftRequest[]; setDrafts: (update: (current: DraftRequest[] | null) => DraftRequest[] | null) => void; onBack: () => void }) {
  const queryClient = useQueryClient();
  const recipients = useQuery({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients() });
  const change = (key: string, next: Partial<DraftRequest>) => setDrafts(current => current?.map(draft => (draft.key === key ? { ...draft, ...next } : draft)) ?? null);
  const open = drafts.filter(draft => draft.status !== 'done' && draft.included.length > 0);
  const sending = drafts.some(draft => draft.status === 'sending');
  const finished = drafts.some(draft => draft.status === 'done') && open.length === 0;

  const send = async () => {
    const blocked = open.find(draft => draftProblem(draft));
    if (blocked) {
      change(blocked.key, { error: draftProblem(blocked) });
      toast.error(draftProblem(blocked));
      return;
    }
    // One at a time, so one failure never hides which requests went out.
    for (const draft of open) {
      const { place, edits } = draft;
      const details = requestDetails(draft);
      const count = (value: string) => (value.trim() === '' ? null : Number(value));
      change(draft.key, { status: 'sending', error: '' });
      try {
        const result = await sendRequestFromActivity({ data: {
          submissionKey: draft.key,
          activityIds: draft.included,
          locationOfSewer: place.location.trim(),
          crossStreet: place.crossStreet || undefined,
          zipCode: place.zipCode || undefined,
          latitude: place.latitude!,
          longitude: place.longitude!,
          activityLevel: details.merged.activityLevel ?? edits.level ?? null,
          foodAndGarbageSources: details.food || undefined,
          harborageSitesObserved: details.harborage || undefined,
          additionalInformation: edits.additionalInformation || undefined,
          treeWellsWithActivity: count(details.treeWells),
          catchBasinsWithActivity: count(details.catchBasins),
          photoUrls: details.photoUrls,
        } });
        change(draft.key, { status: 'done', result });
      } catch (error) {
        change(draft.key, { status: 'draft', error: error instanceof Error ? error.message : 'Could not send this request. Try again.' });
      }
    }
    await Promise.all(['review', 'activityMap', 'baiting', 'complaints', 'pestecTreatmentVisits'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
  };

  return (
    <div className="mx-auto w-full max-w-3xl pb-28">
      <Button type="button" variant="ghost" className="-ml-3 mb-2 h-11" onClick={onBack} disabled={sending}>
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />All activity
      </Button>
      <header className="mb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{finished ? 'Baiting requests' : `Send ${plural(open.length, 'baiting request')}`}</h1>
        {!finished && <p className="mt-1 text-sm text-muted-foreground">Each request covers activity within 500 feet. Check it, then send it to Pestec.</p>}
      </header>

      {recipients.isSuccess && recipients.data.length === 0 && !finished && (
        <p role="status" className="mb-4 flex items-start gap-3 rounded-lg bg-warning p-4 text-sm text-warning-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>No Pestec email is saved, so requests will be kept as Not sent. Add one in <Link to="/settings" className="font-medium underline underline-offset-2">Settings</Link> first.</span>
        </p>
      )}

      <ol className="space-y-4">
        {drafts.map((draft, index) => (
          <li key={draft.key} className="rounded-lg border bg-card">
            {draft.status === 'done' && draft.result
              ? <DraftResult result={draft.result} location={draft.place.location} />
              : <DraftEditor draft={draft} number={index + 1} total={drafts.length} onChange={next => change(draft.key, { error: '', ...next })} />}
          </li>
        ))}
      </ol>

      <div className="fixed inset-x-0 bottom-[var(--bottom-nav-h,0px)] z-30 border-t bg-card px-4 py-3">
        <div className="mx-auto max-w-3xl">
          {finished
            // The queue lists only requests Pestec has, so an unsent one is found under Requests.
            ? <Button asChild className="h-12 w-full text-base">{drafts.some(draft => draft.result?.sent) ? <Link to="/pestec">Open Sewer Baiting Queue</Link> : <Link to="/baiting-requests">Open requests</Link>}</Button>
            : (
              <Button className="h-12 w-full text-base" onClick={() => void send()} disabled={sending || open.length === 0}>
                {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
                {sending ? 'Sending…' : `Send ${plural(open.length, 'request')} to Pestec`}
              </Button>
            )}
        </div>
      </div>
    </div>
  );
}

const NOT_SENT_REASON: Record<string, string> = {
  no_recipient: 'Saved, not sent: no Pestec email is saved in Settings.',
  test_inbox: 'Sent to the test inbox only. Nothing went to Pestec.',
  already_sent: 'This request was already sent to Pestec.',
};

function DraftResult({ result, location }: { result: NonNullable<DraftRequest['result']>; location: string }) {
  return (
    <div className="flex items-start gap-3 p-4 text-sm" role="status">
      {result.sent ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-foreground" aria-hidden="true" />}
      <div className="min-w-0">
        <Link to="/baiting-requests/$id" params={{ id: result.id }} className="font-semibold text-link underline underline-offset-2">{result.requestNumber}</Link>
        <p className="break-words">{location}</p>
        <p className="mt-0.5 text-muted-foreground">{result.sent ? 'Sent to Pestec.' : NOT_SENT_REASON[result.deliveryReason] ?? 'Saved, but the email did not go out. Open the request to send it again.'}</p>
      </div>
    </div>
  );
}

function DraftEditor({ draft, number, total, onChange }: { draft: DraftRequest; number: number; total: number; onChange: (next: Partial<DraftRequest>) => void }) {
  const { place, edits } = draft;
  const [movingPin, setMovingPin] = useState(place.latitude === null);
  const details = requestDetails(draft);
  const { merged } = details;
  const id = (name: string) => `${name}-${draft.key}`;
  const setPlace = (next: Partial<Place>) => onChange({ place: { ...place, ...next } });
  const setEdits = (next: Edits) => onChange({ edits: { ...edits, ...next } });
  const recent = useQuery({
    queryKey: ['baiting', 'duplicates', place.latitude, place.longitude],
    queryFn: () => checkDuplicateBaitingRequests({ data: { latitude: place.latitude, longitude: place.longitude } }),
    enabled: place.latitude !== null && place.longitude !== null,
  });

  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {total > 1 && <p className="text-xs text-muted-foreground">Request {number} of {total}</p>}
          <h2 className="break-words text-lg font-semibold">{place.location || 'Location needed'}</h2>
          <p className="text-sm text-muted-foreground">{[place.crossStreet ? `near ${place.crossStreet}` : '', place.zipCode].filter(Boolean).join(' · ')}</p>
        </div>
        {(merged.activityLevel ?? edits.level) && <Badge className={activityLevelBadgeClass(merged.activityLevel ?? edits.level ?? '')}>{merged.activityLevel ?? edits.level} overall</Badge>}
      </div>

      {(recent.data?.length ?? 0) > 0 && (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-warning p-3 text-sm text-warning-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Requested here in the last 30 days: {recent.data!.map(item => `${item.requestNumber || item.location} (${formatDay(item.dateObserved)})`).join(', ')}.</span>
        </p>
      )}

      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Activity on this request</legend>
        <ul className="divide-y rounded-lg border">
          {draft.spots.map(spot => {
            const checked = draft.included.includes(spot.id);
            return (
              <li key={spot.id}>
                <label htmlFor={id(spot.id)} className="flex min-h-12 cursor-pointer items-start gap-3 px-3 py-2.5">
                  <Checkbox id={id(spot.id)} className="mt-0.5 h-5 w-5" checked={checked} onCheckedChange={() => onChange({ included: checked ? draft.included.filter(item => item !== spot.id) : [...draft.included, spot.id] })} />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block break-words font-medium">{spot.location}</span>
                    <span className="block text-xs text-muted-foreground">{dateTime(spot.loggedAt)} · {spot.technicianName}</span>
                    <span className="block text-xs text-muted-foreground">{spotSigns(spot)}</span>
                    {draft.nearbyIds.includes(spot.id) && <span className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-xs">Added: within 500 feet</span>}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      {!merged.activityLevel && (
        <Field label="Overall level (optional)" hint="No level was logged for this activity.">
          <ChoiceChips name="Overall level" options={SIGN_LEVELS} columns={3} value={edits.level} onChange={level => setEdits({ level })} />
        </Field>
      )}

      {merged.photos.length > 0 && <PhotoChoice photos={merged.photos} chosen={details.photoUrls} onChange={photoUrls => setEdits({ photoUrls })} />}

      <Field label="Food or garbage sources" htmlFor={id('food')} hint="Pestec sees this."><Textarea id={id('food')} rows={2} className={fieldTextareaClass} maxLength={5000} value={details.food} onChange={event => setEdits({ foodAndGarbageSources: event.target.value })} /></Field>
      <Field label="Harborage sites" htmlFor={id('harborage')} hint="Pestec sees this."><Textarea id={id('harborage')} rows={2} className={fieldTextareaClass} maxLength={5000} value={details.harborage} onChange={event => setEdits({ harborageSitesObserved: event.target.value })} /></Field>

      <details className="group rounded-lg border" open={movingPin || undefined}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          Sewer pin and details
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="space-y-4 border-t p-3">
          <Field label="Sewer location" htmlFor={id('location')}><Input id={id('location')} className={fieldInputClass} maxLength={500} value={place.location} onChange={event => setPlace({ location: event.target.value })} /></Field>
          <Field label="Cross street" htmlFor={id('cross')}><Input id={id('cross')} className={fieldInputClass} maxLength={300} value={place.crossStreet} onChange={event => setPlace({ crossStreet: event.target.value })} /></Field>
          {movingPin
            ? <LocationPicker value={place} hint="Tap the map or drag the pin to the sewer." onChange={point => setPlace({ latitude: point.latitude, longitude: point.longitude, location: point.address || place.location, crossStreet: point.crossStreet ?? '', zipCode: point.zipCode || place.zipCode })} />
            : <Button type="button" variant="outline" className="h-11" onClick={() => setMovingPin(true)}><MapPin className="mr-2 h-4 w-4" aria-hidden="true" />Move the sewer pin</Button>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tree wells" htmlFor={id('wells')}><Input id={id('wells')} inputMode="numeric" className={fieldInputClass} value={details.treeWells} onChange={event => setEdits({ treeWells: event.target.value })} /></Field>
            <Field label="Catch basins" htmlFor={id('basins')}><Input id={id('basins')} inputMode="numeric" className={fieldInputClass} value={details.catchBasins} onChange={event => setEdits({ catchBasins: event.target.value })} /></Field>
          </div>
          {draft.included.length > 1 && <p className="text-xs text-muted-foreground">Counts are added up across pins. Lower them if the same ones were logged twice.</p>}
          <Field label="Message to Pestec" htmlFor={id('info')} hint="Pestec sees this. Leave out names and contact details."><Textarea id={id('info')} rows={3} className={fieldTextareaClass} maxLength={5000} value={edits.additionalInformation ?? ''} onChange={event => setEdits({ additionalInformation: event.target.value })} /></Field>
        </div>
      </details>

      {draft.error && <p role="alert" className="text-sm font-medium text-destructive">{draft.error}</p>}
    </div>
  );
}

function PhotoChoice({ photos, chosen, onChange }: { photos: MergedActivity['photos']; chosen: string[]; onChange: (urls: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">Photos for Pestec ({chosen.length} of 3)</legend>
      <ul className="flex flex-wrap gap-2">
        {photos.map((photo, index) => {
          const picked = chosen.includes(photo.url);
          return (
            <li key={photo.url}>
              <button
                type="button"
                aria-pressed={picked}
                aria-label={`Photo ${index + 1}: ${photo.filename}`}
                disabled={!picked && chosen.length >= 3}
                onClick={() => onChange(picked ? chosen.filter(url => url !== photo.url) : [...chosen, photo.url])}
                className={`relative block overflow-hidden rounded-lg border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${picked ? 'border-primary' : 'border-border'}`}
              >
                <img src={photo.url} alt="" className="h-20 w-20 object-cover" />
                {picked && <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="h-3.5 w-3.5" aria-hidden="true" /></span>}
              </button>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
