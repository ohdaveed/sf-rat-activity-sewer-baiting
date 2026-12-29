import { useEffect, useRef, useState } from 'react';
import { BackLink, MAP } from './BackLink';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, Lock, Send } from 'lucide-react';
import { useToastClearance } from '@project/components/hooks/use-toast-clearance';
import { Button } from '@project/components/ui/button';
import { Checkbox } from '@project/components/ui/checkbox';
import { Card } from '@project/components/ui/card';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { getActivityMapData } from '../lib/activity-map.functions';
import type { ActivityMapPayload, MapActivityAreaItem } from '../lib/activity-map.types';
import { formatDay } from '../lib/dates';
import { lookupCrossStreet } from '../lib/location.functions';
import { feetBetween, TREATMENT_LABELS } from '../lib/locations';
import { getMyAccess, listPestecRecipients } from '../lib/reports.functions';
import {
  AREA_FEET, areaInstruction, CONTEXT_FEET, DEFAULT_AREA_REQUEST_FEET, DEFAULT_SUPPORT_FEET, isReadySource, RECENT_BAIT_FEET, recentlyBaited, sendKey, sourceBlock, sourceProblem, suggestedSources, supportInReach,
  type SendKey, type SourcePoint, type SourceType,
} from '../lib/source-request';
import { getRequestsAtPoint, getSourceActivity, sendSourceBaitingRequest } from '../lib/source-request.functions';
import { NOT_SENT_REASON, PhotoChoice } from './ActivityReview';
import { ChoiceChips, Field, fieldInputClass, fieldTextareaClass, nativeSelectClass, ToggleRow } from './field-controls';
import { LocationPicker } from './LocationPicker';
import { FixInReview, SourcePicker, sourceDetail, sourceTitle } from './SourcePicker';
import { RequestLink } from './RequestSupport';
import { StaffNotes } from './StaffNotes';
import { SupportingActivityPicker } from './SupportingActivityPicker';

const PLACED_TYPES = ['Catch basin', 'Sewer manhole', 'Burrow'] as const;
const MAX_PHOTOS = 3;
const STALE_QUERIES = ['review', 'locations', 'activityMap', 'baiting', 'complaints', 'pestecTreatmentVisits'];

/** A place nobody logged: one source, or an area to search. */
type Placed = { type: SourceType | ''; latitude: number | null; longitude: number | null; address: string; crossStreet: string; zipCode: string; exactSpot: string; areaFeet: number };
type Result = Awaited<ReturnType<typeof sendSourceBaitingRequest>>;

/** Lets a supervisor ask Pestec to treat one source or a small area, backed by activity nearby. */
export function SourceRequest({ areaId, start }: { areaId?: string; start: SourcePoint | null }) {
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  const map = useQuery({ queryKey: ['activityMap', 'data'], queryFn: () => getActivityMapData(), enabled: access.data?.isSupervisor === true, staleTime: 30_000 });
  if (access.isPending || (access.data?.isSupervisor && map.isPending)) {
    return <div className="mx-auto max-w-3xl animate-pulse space-y-4" aria-label="Loading activity"><div className="h-10 w-64 rounded bg-muted" /><div className="h-40 rounded-lg bg-muted" /></div>;
  }
  if (access.isSuccess && !access.data.isSupervisor) {
    return (
      <Card asChild className="mx-auto flex max-w-3xl items-start gap-3 p-5 text-sm">
        <p>
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          Only supervisors review activity and send baiting requests. Ask a supervisor to add you in Settings.
        </p>
      </Card>
    );
  }
  if (access.isError || map.isError || !map.data) {
    return (
      <Card className="mx-auto max-w-3xl p-6 text-center">
        <p role="alert" className="text-sm">Could not load the activity near here.</p>
        <Button type="button" variant="outline" className="mt-4 h-11" onClick={() => { void access.refetch(); void map.refetch(); }}>Try again</Button>
      </Card>
    );
  }
  return <RequestForm data={map.data} areaId={areaId} start={start} />;
}

function RequestForm({ data, areaId, start }: { data: ActivityMapPayload; areaId?: string; start: SourcePoint | null }) {
  const bar = useToastClearance();
  const queryClient = useQueryClient();
  const recipients = useQuery({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients(), staleTime: 30_000 });
  const lastKey = useRef<SendKey | null>(null);
  const opened = data.areas.find(area => area.id === areaId);
  const pin = start ?? (opened && opened.latitude !== null && opened.longitude !== null ? { latitude: opened.latitude, longitude: opened.longitude } : null);

  const suggested = pin ? suggestedSources(data.areas, pin, DEFAULT_SUPPORT_FEET) : [];
  // Kept as it was chosen. After a send whose answer was lost, the map says it was sent, and a retry still needs it here.
  const [source, setSource] = useState<MapActivityAreaItem | null>(opened && isReadySource(opened) ? opened : null);
  /** Read once. After a send whose answer was lost, the activity is on that request, and that is no reason to stop a retry. */
  const [blocked] = useState(() => (opened ? sourceBlock(opened) : areaId ? { reason: 'It may have been moved or removed.' } : null));
  /** The last one found with "Choose other logged activity". It stays in the list after another choice is made. */
  const [found, setFound] = useState<MapActivityAreaItem | null>(null);
  const pinned = [source, found, opened && isReadySource(opened) ? opened : null].filter((area, index, all) => area !== null && all.findIndex(other => other?.id === area.id) === index) as MapActivityAreaItem[];
  const logged = [...pinned.filter(area => !suggested.some(other => other.id === area.id)), ...suggested];

  /** `id:` and the activity, "else" for a source placed on the map, or "area". */
  const [choice, setChoice] = useState(opened && isReadySource(opened) ? `id:${opened.id}` : '');
  // With nothing to pick near the pin, the search is the way to pick activity, so it starts open.
  const [finding, setFinding] = useState(!logged.some(isReadySource));
  const focusChosen = useRef(false);
  const chosenRadio = useRef<HTMLInputElement>(null);
  /** The notice about a request already here. */
  const stopped = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusChosen.current) return;
    focusChosen.current = false;
    chosenRadio.current?.focus();
  });
  const nearAddress = opened ?? (pin ? data.areas.find(area => (feetBetween(pin, area) ?? Infinity) <= RECENT_BAIT_FEET) : undefined);
  const [placed, setPlaced] = useState<Placed>({
    type: '', latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null, address: nearAddress?.location ?? '', crossStreet: '', zipCode: nearAddress?.zipCode ?? '', exactSpot: '', areaFeet: DEFAULT_AREA_REQUEST_FEET,
  });
  const [supportingIds, setSupportingIds] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[] | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** Send was tried, so a request found here may be this one. From then on the server decides. */
  const [tried, setTried] = useState(false);
  const [showProblem, setShowProblem] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);

  // Never served from memory alone: the notice sends people off to delete or send the request it names, and then they come back.
  const details = useQuery({ queryKey: ['activityMap', 'source', source?.id], queryFn: () => getSourceActivity({ data: { id: source!.id } }), enabled: Boolean(source), staleTime: 0 });
  const area = choice === 'area';
  const type: SourceType | '' = area ? 'Area' : placed.type;
  const point: SourcePoint | null = source
    ? { latitude: source.latitude!, longitude: source.longitude! }
    : choice && placed.latitude !== null && placed.longitude !== null ? { latitude: placed.latitude, longitude: placed.longitude } : null;
  const ticked = supportingIds.filter(id => id !== source?.id);
  const atPoint = useQuery({
    queryKey: ['activityMap', 'requestsAt', point?.latitude, point?.longitude],
    queryFn: () => getRequestsAtPoint({ data: point! }),
    enabled: Boolean(point) && !source && !tried,
    staleTime: 0,
  });
  const here = tried ? undefined : source ? details.data?.requests : point ? atPoint.data : undefined;
  const evidence = point ? supportInReach(ticked, data.areas, point) : ticked;
  const photos = source ? details.data?.photos ?? [] : [];
  const logDetails = [
    ['Food or garbage sources', details.data?.foodAndGarbageSources],
    ['Harborage sites', details.data?.harborageSitesObserved],
    ['Tree wells with activity', details.data?.treeWellsWithActivity],
    ['Catch basins with activity', details.data?.catchBasinsWithActivity],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
  const chosenPhotos = photoUrls ?? photos.slice(0, MAX_PHOTOS).map(photo => photo.url);

  const problem = here?.unsentRequest ? 'A request for this location is saved but not sent. Send or delete that one first.'
    : here?.openRequest && !confirmOpen ? 'Pestec already has a request here. Tick the box to send another.'
    : !choice ? sourceProblem({ source: null, supportingIds: evidence })
    : source ? (source.locationRecordId ? details.isPending ? 'Loading this activity. Try again in a moment.' : '' : 'Choose a location for this activity in Review first.')
    : sourceProblem({ source: { ...placed, type }, supportingIds: evidence });
  const bait = point ? recentlyBaited(data.pestec ?? [], point, area ? placed.areaFeet : RECENT_BAIT_FEET, data.today) : '';
  const complaints = point
    ? data.complaints.flatMap(complaint => { const feet = feetBetween(point, complaint); return feet !== null && feet <= CONTEXT_FEET ? [{ complaint, feet }] : []; }).sort((a, b) => a.feet - b.feet)
    : [];

  /** A different source has its own open requests and photos. */
  const choose = (next: string, item = logged.find(area => next === `id:${area.id}`) ?? null) => {
    setChoice(next);
    setSource(item);
    setPhotoUrls(null);
    setNeedsConfirm(false);
    setConfirmOpen(false);
    setTried(false);
    setShowProblem(false);
    setError('');
    if (next === 'area' && placed.latitude !== null && placed.longitude !== null && !placed.crossStreet) void fillCrossStreet(placed.latitude, placed.longitude, true);
  };
  const pick = (item: MapActivityAreaItem) => {
    setFound(item);
    choose(`id:${item.id}`, item);
    setFinding(false);
    focusChosen.current = true;
  };
  const place = (next: Partial<Placed>) => setPlaced(current => ({ ...current, ...next }));

  // The city's intersection list finds cross streets Google leaves out. Typing one in still works without it.
  const fillCrossStreet = async (latitude: number, longitude: number, whole: boolean, street?: string) => {
    try {
      const found = await lookupCrossStreet({ data: { latitude, longitude, street } });
      const name = whole ? found?.intersection : found?.crossStreet;
      if (name) setPlaced(current => (current.latitude === latitude && current.longitude === longitude && !current.crossStreet ? { ...current, crossStreet: name } : current));
    } catch { /* optional */ }
  };

  const send = async () => {
    if (problem) {
      setShowProblem(true);
      // On a phone the notice is often scrolled away, and it holds the box to tick or the request to open.
      const fix = stopped.current?.querySelector('button') ?? stopped.current?.querySelector('a');
      fix?.focus({ preventScroll: true });
      stopped.current?.scrollIntoView({ block: 'center' });
      return;
    }
    // Keeps the ticked box in view once the notice above it is gone.
    if (confirmOpen) setNeedsConfirm(true);
    setTried(true);
    setSending(true);
    setError('');
    try {
      const request = {
        source: source ? { activityId: source.id } : {
          type: type as SourceType, latitude: placed.latitude!, longitude: placed.longitude!, address: placed.address,
          crossStreet: placed.crossStreet || undefined, zipCode: placed.zipCode || undefined,
          exactSpot: area ? undefined : placed.exactSpot, areaFeet: area ? placed.areaFeet : undefined,
        },
        supportingIds: evidence,
        additionalInformation: message.trim() || undefined,
        photoUrls: source ? chosenPhotos : [],
      };
      lastKey.current = sendKey(lastKey.current, request, () => crypto.randomUUID());
      setResult(await sendSourceBaitingRequest({ data: { ...request, submissionKey: lastKey.current.key, confirmOpen } }));
      window.scrollTo({ top: 0 });
    } catch (failure) {
      const text = failure instanceof Error ? failure.message : 'Could not send this request. Try again.';
      setError(text);
      if (text.includes('Tick the box')) setNeedsConfirm(true);
    } finally {
      setSending(false);
      await Promise.all(STALE_QUERIES.map(name => queryClient.invalidateQueries({ queryKey: [name] })));
    }
  };

  const heading = (
    <>
      <BackLink record="/map/request" fallback={MAP} className="mb-2" />
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{result ? result.requestNumber : 'Request baiting'}</h1>
    </>
  );

  if (result) {
    return (
      <div className="mx-auto w-full max-w-3xl">
        {heading}
        <div className="mt-4 rounded-lg border bg-card" role="status">
          <p className="flex items-start gap-3 p-4 text-sm font-medium">
            {result.sent ? <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> : <AlertTriangle className="h-5 w-5 shrink-0 text-warning-foreground" aria-hidden="true" />}
            {result.sent ? 'Sent to Pestec.' : NOT_SENT_REASON[result.deliveryReason] ?? 'Saved, but the email may not have gone out. Try again here, or open the request.'}
          </p>
        </div>
        {error && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{error}</p>}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {result.deliveryReason === 'send_failed' && <Button className="h-12 text-base" onClick={() => void send()} disabled={sending}>{sending ? 'Sending…' : 'Try sending again'}</Button>}
          <Button asChild variant={result.deliveryReason === 'send_failed' ? 'outline' : 'default'} className="h-12 text-base"><Link to="/baiting-requests/$id" params={{ id: result.id }}>Open request</Link></Button>
        </div>
      </div>
    );
  }

  const option = (value: string, title: string, detail: string) => (
    <label key={value} className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring ${choice === value ? 'border-primary bg-secondary' : 'hover:bg-primary/[0.08] active:bg-primary/10'}`}>
      <input ref={choice === value ? chosenRadio : undefined} type="radio" name="source" className="mt-0.5 h-5 w-5 shrink-0 accent-primary" checked={choice === value} onChange={() => choose(value)} />
      <span className="min-w-0"><span className="block break-words font-medium">{title}</span><span className="block text-xs text-muted-foreground">{detail}</span></span>
    </label>
  );

  return (
    <div className="mx-auto w-full max-w-3xl">
      <header className="mb-5">
        {heading}
        <p className="mt-1 text-sm text-muted-foreground">Pestec gets one email about this location. Supporting activity stays in Review.</p>
      </header>

      {recipients.isSuccess && recipients.data.length === 0 && (
        <p role="status" className="mb-4 flex items-start gap-3 rounded-lg bg-warning p-4 text-sm text-warning-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>No Pestec email is saved, so this will be kept as Not sent. Add one in <Link to="/settings" className="font-medium underline underline-offset-2">Settings</Link> first.</span>
        </p>
      )}

      <div className="space-y-8">
        <section aria-labelledby="what-to-treat">
          <h2 id="what-to-treat" className="mb-3 text-lg font-semibold">What to treat</h2>
          {blocked && (
            <div className="mb-3 rounded-lg bg-warning p-4 text-sm text-warning-foreground">
              <p className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">You can’t send the activity you opened{opened?.location ? `, ${opened.location}` : ''}. {blocked.reason}</span>
              </p>
              {opened && blocked.fix && <div className="pl-7"><FixInReview id={opened.id}>{blocked.fix}</FixInReview></div>}
            </div>
          )}
          <fieldset className="space-y-2">
            <legend className="sr-only">What should Pestec treat?</legend>
            {pin && logged.length === 0 && <p className="text-sm text-muted-foreground">No logged activity to treat within {DEFAULT_SUPPORT_FEET} feet of this pin.</p>}
            {logged.map(item => (item.locationRecordId ? option(`id:${item.id}`, sourceTitle(item), sourceDetail(item, pin)) : (
              <div key={item.id} className="rounded-lg border p-3 text-sm">
                <p className="break-words font-medium">{sourceTitle(item)}</p>
                <p className="text-xs text-muted-foreground">{sourceDetail(item, pin)}</p>
                <FixInReview id={item.id} />
              </div>
            )))}
            <div className="rounded-lg border">
              <button type="button" aria-expanded={finding} aria-controls="find-activity" onClick={() => setFinding(open => !open)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg p-3 text-left text-sm font-medium hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {logged.length ? 'Choose other logged activity' : 'Choose logged activity'}
                <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${finding ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              <div id="find-activity" hidden={!finding} className="border-t p-3">
                {finding && <SourcePicker areas={data.areas} center={pin} chosenId={source?.id} truncated={data.truncated.areas} onPick={pick} />}
              </div>
            </div>
            {option('else', 'Somewhere else', 'A catch basin, PG&E vault or tree well burrow nobody has logged.')}
            {pin && option('area', 'Area around this pin', 'When you don’t know which catch basin or PG&E vault is the source.')}
          </fieldset>

          {choice && !source && (
            <div className="mt-4 space-y-4 rounded-lg border bg-card p-4">
              {!area && (
                <Field label="What is it?">
                  <ChoiceChips name="What is it?" options={PLACED_TYPES} labels={TREATMENT_LABELS} value={PLACED_TYPES.find(item => item === placed.type) ?? null} onChange={next => place({ type: next })} />
                </Field>
              )}
              <LocationPicker
                value={{ latitude: placed.latitude, longitude: placed.longitude }}
                hint={area ? 'Tap the map to move the center of the area.' : 'Tap the map where the source is.'}
                onChange={found => {
                  place({ latitude: found.latitude, longitude: found.longitude, address: found.address ?? '', crossStreet: '', zipCode: found.zipCode ?? '' });
                  setNeedsConfirm(false);
                  setConfirmOpen(false);
                  setTried(false);
                  void fillCrossStreet(found.latitude, found.longitude, area, found.street);
                }}
              />
              <Field label="Nearest address" htmlFor="source-address"><Input id="source-address" className={fieldInputClass} maxLength={300} value={placed.address} onChange={event => place({ address: event.target.value })} /></Field>
              {area ? (
                <>
                  <Field label="Nearest intersection" htmlFor="source-cross" hint="Example: 16th St & Mission St."><Input id="source-cross" className={fieldInputClass} maxLength={200} value={placed.crossStreet} onChange={event => place({ crossStreet: event.target.value })} /></Field>
                  <Field label="How far should they look?" htmlFor="source-feet">
                    <select id="source-feet" className={nativeSelectClass} value={placed.areaFeet} onChange={event => place({ areaFeet: Number(event.target.value) })}>
                      {AREA_FEET.map(feet => <option key={feet} value={feet}>{feet} feet</option>)}
                    </select>
                  </Field>
                  {placed.crossStreet.trim() && <p className="text-xs text-muted-foreground">Pestec reads: “{areaInstruction({ sourceType: 'Area', areaFeet: placed.areaFeet, crossStreet: placed.crossStreet })}”</p>}
                </>
              ) : (
                <>
                  <Field label="Cross street (optional)" htmlFor="source-cross"><Input id="source-cross" className={fieldInputClass} maxLength={200} value={placed.crossStreet} onChange={event => place({ crossStreet: event.target.value })} /></Field>
                  <Field label="Where exactly?" htmlFor="source-spot" hint="Pestec sees this. Example: NW corner, in front of the bus stop."><Input id="source-spot" className={fieldInputClass} maxLength={200} value={placed.exactSpot} onChange={event => place({ exactSpot: event.target.value })} /></Field>
                </>
              )}
            </div>
          )}

          {here?.unsentRequest && (
            <div ref={stopped} className="mt-3 rounded-lg bg-warning p-4 text-sm text-warning-foreground">
              <p role="status" className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>A request for this location is saved but not sent: <RequestLink request={here.unsentRequest} />. Send or delete that one first.</span>
              </p>
            </div>
          )}
          {here?.openRequest && !here.unsentRequest && (
            <div ref={stopped} className="mt-3 rounded-lg bg-warning p-4 text-sm text-warning-foreground">
              <p role="status" className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Pestec already has <RequestLink request={here.openRequest} /> here, sent {formatDay(here.openRequest.sentAt.slice(0, 10))}, and hasn’t finished it.</span>
              </p>
              <label htmlFor="confirm-open-here" className="mt-1 flex min-h-11 cursor-pointer items-center gap-3 font-medium">
                <Checkbox id="confirm-open-here" className="bg-card" checked={confirmOpen} onCheckedChange={next => setConfirmOpen(next === true)} />
                Send another request anyway
              </label>
            </div>
          )}

          {bait && (
            <p role="status" className="mt-3 flex items-start gap-3 rounded-lg bg-warning p-4 text-sm text-warning-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Pestec baited here on {formatDay(bait)}. You can still send this.
            </p>
          )}
        </section>

        {point && (
          <section aria-labelledby="supporting">
            <h2 id="supporting" className="text-lg font-semibold">Supporting activity{source ? ' (optional)' : ''}</h2>
            <p className="mb-3 mt-1 text-sm text-muted-foreground">Pestec sees how many there are and the highest level, not the addresses.</p>
            {data.truncated.areas && <p className="mb-3 text-xs text-muted-foreground">There is more activity than the map can load, so older activity may be missing here.</p>}
            <SupportingActivityPicker areas={data.areas} center={point} today={data.today} sourceId={source?.id} value={evidence} onChange={setSupportingIds} />
            {complaints.length > 0 && (
              <details className="mt-3 rounded-lg border">
                <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Complaints within {CONTEXT_FEET} feet ({complaints.length})</summary>
                <div className="border-t p-3">
                  <p className="mb-2 text-xs text-muted-foreground">For your information only. A complaint can’t support a request until a technician logs activity there.</p>
                  <ul className="divide-y">
                    {complaints.map(({ complaint, feet }) => (
                      <li key={complaint.id}><Link to="/complaints/$id" params={{ id: complaint.id }} className="flex min-h-11 items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate text-link underline underline-offset-2">{complaint.address || complaint.complaintId}</span><span className="shrink-0 text-xs text-muted-foreground">{Math.round(feet)} feet</span></Link></li>
                    ))}
                  </ul>
                </div>
              </details>
            )}
          </section>
        )}

        {point && (
          <section aria-labelledby="check-send" className="space-y-4">
            <h2 id="check-send" className="text-lg font-semibold">Check and send</h2>
            {photos.length > 0 && <PhotoChoice photos={photos} chosen={chosenPhotos} max={MAX_PHOTOS} onChange={setPhotoUrls} />}
            <Field label="Message to Pestec (optional)" htmlFor="source-message" hint="Pestec sees this. Leave out names and contact details." count={{ current: message.length, max: 5000 }}><Textarea id="source-message" rows={3} maxLength={5000} className={fieldTextareaClass} value={message} onChange={event => setMessage(event.target.value)} /></Field>
            {details.data && logDetails.length > 0 && (
              <div className="rounded-lg border p-3 text-sm">
                <p className="font-semibold">Pestec also gets this from the technician</p>
                <dl className="mt-2 space-y-2">
                  {logDetails.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd></div>)}
                </dl>
                <p className="mt-2 text-xs text-muted-foreground">To change it, send this activity from <Link to="/review" search={{ area: source?.id }} className="text-link underline underline-offset-2">Review</Link> instead.</p>
              </div>
            )}
            {source && details.data && <StaffNotes complaintIds={details.data.complaintIds} />}
          </section>
        )}
      </div>

      <div ref={bar} className="fixed left-[var(--nav-rail-w,0px)] right-0 bottom-[var(--bottom-nav-h,0px)] z-30 border-t bg-card px-4 py-3">
        <div className="mx-auto max-w-3xl space-y-2">
          {(error || (showProblem && problem)) && <p role="alert" className="text-sm font-medium text-destructive">{showProblem && problem ? problem : error}</p>}
          {needsConfirm && <ToggleRow id="confirm-open" label="Send another request here" checked={confirmOpen} onChange={setConfirmOpen} />}
          <Button className="h-12 w-full text-base" onClick={() => void send()} disabled={sending || (needsConfirm && !confirmOpen)}>
            {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
            {sending ? 'Sending…' : 'Send to Pestec'}
          </Button>
        </div>
      </div>
    </div>
  );
}
