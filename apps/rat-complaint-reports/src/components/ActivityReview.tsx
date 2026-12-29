import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, Loader2, Lock, Map as MapIcon, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useToastClearance } from '@project/components/hooks/use-toast-clearance';
import { filterChipClass } from '@project/components/lib/choice-styles';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Checkbox } from '@project/components/ui/checkbox';
import { ExtendedFab, FabDock } from '@project/components/ui/extended-fab';
import { Input } from '@project/components/ui/input';
import { PickedCheck } from '@project/components/ui/picked-check';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@project/components/ui/tabs';
import { Textarea } from '@project/components/ui/textarea';
import { parseCatchBasinNotes, SENT_NOT_SAVED } from '../lib/baiting-logic';
import { highestLevel, mergeSpots, reportGaps, type MergedActivity, type ReviewSpot } from '../lib/activity-groups';
import { getActivityMapData } from '../lib/activity-map.functions';
import type { ActivityMapPayload } from '../lib/activity-map.types';
import { activityRow } from '../lib/activity-row';
import { listActivityToReview, sendRequestBatch } from '../lib/activity-review.functions';
import type { ReviewLocation } from '../lib/activity-review.server';
import { reviewWaiting } from '../lib/attention';
import { formatDay } from '../lib/dates';
import { batchProblem, groupByDate, MAX_BATCH_LOCATIONS, MAX_REQUEST_PHOTOS, type TreatmentPoint } from '../lib/locations';
import { setTreatmentPoint } from '../lib/locations.functions';
import { getMyAccess, listPestecRecipients } from '../lib/reports.functions';
import { isDemoText, matchesSeverity, openingTab, REVIEW_SEVERITIES, type ReviewSeverity, type ReviewTab } from '../lib/review-board';
import { SIGN_LEVELS, type SignLevel } from '../lib/sign-levels';
import { mainPoint, RECENT_BAIT_FEET, recentlyBaited } from '../lib/source-request';
import { stillToSend } from '../lib/treatment-failures';
import { ActivityTable, TreatmentPointSelect } from './ActivityTable';
import { ChoiceChips, Field, fieldInputClass, fieldTextareaClass, nativeSelectClass } from './field-controls';
import { HideDemoSwitch, useHideDemo } from './HideDemoSwitch';
import { RequestLink } from './RequestSupport';
import { StaffNotes } from './StaffNotes';
import { LoggedActivityEdits } from './LoggedActivityDialog';
import { NeedsLocation } from './NeedsLocation';
import { RepeatBasins, repeatBasinsQuery, visibleBasins } from './RepeatBasins';
import { TreatmentFailures, treatmentFailuresQuery } from './TreatmentFailures';
import { SupportingActivityPicker } from './SupportingActivityPicker';
import { levelTone } from '../lib/status';
import { LevelText } from './LevelText';
import { PlainTooltip } from './PlainTooltip';
import { PinSummary } from './PinSummary';
import { RichTooltip } from './RichTooltip';
import { SelectionBar } from './SelectionBar';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const newestFirst = (spots: ReviewSpot[]) => [...spots].sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));

type Edits = {
  excludedIds: string[];
  supportingIds: string[];
  confirmOpen: boolean;
  level?: SignLevel;
  foodAndGarbageSources?: string;
  harborageSitesObserved?: string;
  treeWells?: string;
  catchBasins?: string;
  additionalInformation?: string;
  photoUrls?: string[];
};
const noEdits: Edits = { excludedIds: [], supportingIds: [], confirmOpen: false };

/** What the request will say: the activity's own details, with the supervisor's edits on top. */
function requestDetails(item: ReviewLocation, edits: Edits) {
  const spots = item.newSpots.filter(spot => !edits.excludedIds.includes(spot.id));
  const merged = mergeSpots(spots);
  const text = (value: number | null) => (value === null ? '' : String(value));
  return {
    spots,
    merged,
    food: edits.foodAndGarbageSources ?? merged.foodAndGarbageSources,
    harborage: edits.harborageSitesObserved ?? merged.harborageSitesObserved,
    treeWells: edits.treeWells ?? text(merged.treeWellsWithActivity),
    catchBasins: edits.catchBasins ?? text(merged.catchBasinsWithActivity),
    photoUrls: (edits.photoUrls ?? merged.photos.map(photo => photo.url)).filter(url => merged.photos.some(photo => photo.url === url)).slice(0, MAX_REQUEST_PHOTOS),
  };
}

const isCount = (value: string) => value.trim() === '' || /^\d{1,3}$/.test(value.trim());

function editProblem(item: ReviewLocation, edits: Edits): string {
  const details = requestDetails(item, edits);
  if (!details.spots.length) return 'Include at least one new pin, or go back and untick this location.';
  const problem = batchProblem(item.location, details.spots, Boolean(item.unsentRequest));
  if (problem) return problem;
  if (item.openRequest && !edits.confirmOpen) return 'Pestec already has a request here. Tick the box to send another.';
  return isCount(details.treeWells) && isCount(details.catchBasins) ? '' : 'Counts must be whole numbers.';
}

/** What the colored dot on a tab means, for people who can't see it. */
const TAB_DOT_MEANS: Partial<Record<ReviewTab, string>> = { location: 'needs a decision', failures: 'treatment did not work' };
const tabClass = 'whitespace-normal px-sm py-sm sm:px-md';
const panelClass = 'mt-0 data-[state=inactive]:hidden';
const emptyClass = 'rounded-lg border border-dashed bg-surface p-2xl text-center font-body text-body-sm text-muted-foreground';

/** Supervisors review logged activity by location here and send it to Pestec, one email for each. */
export function ActivityReview({ areaId, tab, onTab }: { areaId?: string; tab?: ReviewTab; onTab: (tab: ReviewTab) => void }) {
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  const review = useQuery({ queryKey: ['review', 'activity'], queryFn: () => listActivityToReview(), enabled: access.data?.isSupervisor === true, staleTime: 30_000 });
  // Same queries as the tabs below, so the tabs can show their counts.
  const failures = useQuery({ ...treatmentFailuresQuery, enabled: access.data?.isSupervisor === true });
  const basins = useQuery({ ...repeatBasinsQuery, enabled: access.data?.isSupervisor === true });
  // Other pages link to a heading this page had before it got tabs, such as #treatment-failures.
  const hash = useRouterState({ select: state => state.location.hash });
  const [selected, setSelected] = useState<string[]>([]);
  const [severity, setSeverity] = useState<ReviewSeverity>('all');
  const [batch, setBatch] = useState<ReviewLocation[] | null>(null);
  const [openedArea, setOpenedArea] = useState('');
  const [hideDemo, setHideDemo] = useHideDemo();

  // Coming from a pin on the map: go straight to the request for that location.
  useEffect(() => {
    // An older copy may still list activity that is already on a request.
    if (!areaId || areaId === openedArea || !review.data || review.isFetching) return;
    setOpenedArea(areaId);
    const found = review.data.locations.find(item => item.newSpots.some(spot => spot.id === areaId));
    if (found && !found.unsentRequest) setBatch([found]);
    else if (found) setSelected([]);
    else if (review.data.needsLocation.some(spot => spot.id === areaId)) toast.info('Choose a location for this activity first.');
    else toast.info('That activity is already on a baiting request, or has nothing for Pestec to treat.');
  }, [areaId, openedArea, review.data, review.isFetching]);

  if (access.isPending || (access.data?.isSupervisor && review.isPending)) {
    return <div className="animate-pulse space-y-4" aria-label="Loading activity"><div className="h-10 w-64 rounded bg-muted" /><div className="h-40 rounded-lg bg-muted" /><div className="h-40 rounded-lg bg-muted" /></div>;
  }
  if (access.isSuccess && !access.data.isSupervisor) {
    return (
      <p className="mx-auto flex max-w-3xl items-start gap-md rounded-lg bg-surface p-xl font-body text-body-sm">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        Only supervisors review activity and send baiting requests. Ask a supervisor to add you in Settings.
      </p>
    );
  }
  if (access.isError || review.isError || !review.data) {
    return (
      <div className="mx-auto max-w-3xl rounded-lg bg-surface p-xl text-center">
        <p className="font-label text-label-lg font-semibold">Could not load the activity.</p>
        <Button variant="outline" className="mt-lg min-h-tap font-label text-label-md" onClick={() => { void access.refetch(); void review.refetch(); }}>Try again</Button>
      </div>
    );
  }

  if (batch) return <BatchDraft items={batch} onItems={update => setBatch(current => current && update(current))} onBack={() => { setBatch(null); setSelected([]); }} />;

  // Demo records are named DEMO or TEST. The switch only shows while there are some, so it goes away when they are cleared.
  const isDemo = {
    location: (item: ReviewLocation) => isDemoText(item.location.address),
    spot: (spot: ReviewSpot) => isDemoText(spot.location),
    request: (request: { requestNumber: string; address: string }) => isDemoText(request.requestNumber, request.address),
    failure: (item: { location: string }) => isDemoText(item.location),
  };
  const demoCount = review.data.locations.filter(isDemo.location).length + review.data.needsLocation.filter(isDemo.spot).length
    + review.data.saved.filter(isDemo.request).length + (failures.data ?? []).filter(isDemo.failure).length;
  const hiding = hideDemo && demoCount > 0;
  const locations = review.data.locations.filter(item => !hiding || !isDemo.location(item));
  const needsLocation = review.data.needsLocation.filter(spot => !hiding || !isDemo.spot(spot));
  const saved = review.data.saved.filter(request => !hiding || !isDemo.request(request));
  // The same count as the number beside Review: failures Pestec hasn't been told about yet.
  const failuresToSend = failures.data?.filter(item => stillToSend(item) && (!hiding || !isDemo.failure(item))).length;
  const repeats = basins.data && visibleBasins(basins.data, hiding).length;
  const sentLately = review.data.sentLately.total - (hiding ? review.data.sentLately.demo : 0);

  // A location already on a request that hasn't been sent can't be sent again, so it is kept out of the way.
  const sendable = locations.filter(item => !item.unsentRequest);
  const blocked = locations.filter(item => item.unsentRequest);
  // Without the failures the total would be short, so it waits for them.
  const waiting = failuresToSend === undefined ? null : reviewWaiting({ ready: sendable.length, onUnsentRequest: blocked.length, needsLocation: needsLocation.length, failures: failuresToSend });
  const visibleSendable = sendable.filter(item => matchesSeverity(item.newSpots.map(spot => spot.activityLevel), severity));
  const chosen = visibleSendable.filter(item => selected.includes(item.location.id));
  const firstBatch = visibleSendable.slice(0, MAX_BATCH_LOCATIONS).map(item => item.location.id);
  const changeSeverity = (next: ReviewSeverity) => {
    setSeverity(next);
    setSelected(current => current.filter(id => sendable.some(item => item.location.id === id && matchesSeverity(item.newSpots.map(spot => spot.activityLevel), next))));
  };
  const toggle = (id: string) => setSelected(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]));
  const cameForUnplaced = review.data.needsLocation.some(spot => spot.id === areaId);
  const cameForBlocked = blocked.some(item => item.newSpots.some(spot => spot.id === areaId));
  const current = openingTab({ tab: tab ?? (cameForBlocked ? 'ready' : undefined), hash, cameForUnplaced, ready: sendable.length, needsLocation: needsLocation.length });
  const tabs: Array<{ id: ReviewTab; label: string; count: number | undefined }> = [
    { id: 'ready', label: 'Ready to send', count: sendable.length },
    { id: 'location', label: 'Needs a location', count: needsLocation.length },
    { id: 'failures', label: 'Treatment failures', count: failuresToSend },
    { id: 'repeats', label: 'Repeat catch basins', count: repeats },
  ];

  return (
    <div className="w-full">
      <header className="mb-md flex flex-wrap items-center justify-between gap-md">
        <h1 className="min-w-0 font-headline text-headline-lg tracking-tight">Review activity</h1>
        <Button asChild variant="outline" className="min-h-tap max-sm:px-md font-label text-label-md"><Link to="/map"><MapIcon className="mr-2 h-4 w-4" aria-hidden="true" />Map</Link></Button>
      </header>

      <HideDemoSwitch hide={hideDemo} count={demoCount} className="mb-3" onChange={next => { setHideDemo(next); setSelected([]); }} />

      {(Boolean(waiting?.total) || sentLately > 0) && (
        // No progress bar: what waits has no start date, so the two numbers aren't parts of one whole.
        <div className="mb-md space-y-xs font-label text-label-md tabular-nums">
          {waiting && waiting.total > 0 && <p><strong className="font-semibold">{waiting.total} waiting:</strong> {waiting.parts}</p>}
          {sentLately > 0 && <p className="text-muted-foreground">{plural(sentLately, 'pin')} sent to Pestec in the past 30 days</p>}
        </div>
      )}

      <Tabs value={current} onValueChange={value => onTab(value as ReviewTab)}>
        <TabsList aria-label="What to review" className="mb-4 grid w-full grid-cols-2 items-stretch bg-transparent sm:grid-cols-4">
          {tabs.map(item => (
            <TabsTrigger key={item.id} value={item.id} className={tabClass}>
              {item.id === 'location' && Boolean(item.count) && (
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-pill-caution ring-1 ring-pill-caution-ring" />
              )}
              {item.id === 'failures' && Boolean(item.count) && (
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-pill-danger" />
              )}
              <span>{item.label}{item.count !== undefined && ` (${item.count})`}{Boolean(item.count) && TAB_DOT_MEANS[item.id] && <span className="sr-only">, {TAB_DOT_MEANS[item.id]}</span>}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="ready" forceMount className={panelClass}>
          <h2 className="sr-only font-headline text-headline-sm">Ready to send</h2>
          {sendable.length > 0 && (
            <div className="mb-md flex flex-wrap items-center justify-between gap-sm">
              <p className="font-body text-body-sm text-muted-foreground">Tick the locations to send. Pestec gets one email for each.</p>
              <div role="group" aria-label="Filter by severity" className="flex flex-wrap gap-sm">
                {REVIEW_SEVERITIES.map(option => {
                  const on = severity === option;
                  return (
                    <button key={option} type="button" aria-pressed={on} className={filterChipClass(on)} onClick={() => changeSeverity(option)}>
                      <PickedCheck on={on} />{option === 'all' ? 'All' : option}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {visibleSendable.length > 0 ? (
            <>
            <SelectionBar
              id="tick-all-locations" count={chosen.length} all={firstBatch.every(id => selected.includes(id))} total={visibleSendable.length} max={MAX_BATCH_LOCATIONS} scope={severity === 'all' ? '' : severity} className="mb-md rounded-lg"
              onAll={() => setSelected(firstBatch)} onClear={() => setSelected([])}
            />
            <ul className="card-grid">
              {visibleSendable.map(item => <LocationCard key={item.location.id} item={item} checked={selected.includes(item.location.id)} full={chosen.length >= MAX_BATCH_LOCATIONS} onToggle={() => toggle(item.location.id)} />)}
            </ul>
            </>
          ) : (
            <p className={emptyClass}>{sendable.length > 0 ? 'No locations match that severity.' : needsLocation.length > 0 ? 'No location is ready to send. Some activity still needs a location.' : blocked.length > 0 ? 'No location is ready to send.' : 'No activity is waiting for review.'}</p>
          )}
          {blocked.length > 0 && (
            <details className="group mt-md rounded-lg bg-surface" open={cameForBlocked || undefined}>
              <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-md px-lg font-label text-label-md tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                Already on a request that hasn’t been sent ({blocked.length})
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <ul className="divide-y border-t">
                {blocked.map(({ location, newSpots, unsentRequest }) => (
                  <li key={location.id} className="px-lg py-md font-body text-body-sm">
                    <p className="break-words font-label text-label-md font-medium">{location.address || 'No address'}</p>
                    <p className="tabular-nums text-muted-foreground">
                      <Link to="/locations/$id" params={{ id: location.id }} className="relative font-mono text-mono-sm text-link underline underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] sm:after:hidden">{location.locationId}</Link>
                      {` · ${location.type} · ${plural(newSpots.length, 'new pin')}`}
                    </p>
                    <p className="mt-xs">On <Link to="/baiting-requests/$id" params={{ id: unsentRequest!.id }} className="inline-flex min-h-tap items-center font-mono text-mono-sm tabular-nums text-link underline underline-offset-2 sm:inline sm:min-h-0">{unsentRequest!.requestNumber || 'a request'}</Link>. Send or delete that one first.</p>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {saved.length > 0 && (
            <Link to="/baiting-requests" search={{ status: 'Waiting to send' }} className="mt-md flex min-h-tap items-center justify-between gap-md rounded-lg bg-surface px-lg py-sm font-label text-label-md tabular-nums text-link underline underline-offset-2 hover:bg-muted/60">
              Requests not sent yet ({saved.length})
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </TabsContent>

        <TabsContent value="location" forceMount className={panelClass}>
          <NeedsLocation spots={needsLocation} focusId={areaId} />
        </TabsContent>

        <TabsContent value="failures" forceMount className={panelClass}>
          <TreatmentFailures hideDemo={hiding} />
        </TabsContent>

        <TabsContent value="repeats" forceMount className={panelClass}>
          <RepeatBasins hideDemo={hiding} />
        </TabsContent>
      </Tabs>

      {current === 'ready' && chosen.length > 0 && (
        <FabDock>
          <ExtendedFab onClick={() => { setBatch(chosen); window.scrollTo({ top: 0 }); }}><Send aria-hidden="true" />Check and send ({plural(chosen.length, 'location')})</ExtendedFab>
        </FabDock>
      )}
    </div>
  );
}

function LocationCard({ item, checked, full, onToggle }: { item: ReviewLocation; checked: boolean; /** As many are ticked as can go at once. */ full: boolean; onToggle: () => void }) {
  const { location, newSpots, openRequest } = item;
  const id = `location-${location.id}`;
  const level = highestLevel(newSpots.map(spot => spot.activityLevel));
  const supports = [...new Map(newSpots.flatMap(spot => spot.supports).map(request => [request.id, request])).values()];
  return (
    <li className={`rounded-lg bg-surface ${checked ? 'ring-1 ring-primary' : ''}`}>
      <div className="flex items-start gap-md p-lg">
        {/* A 44px target around the box, pulled back so the card keeps its spacing. */}
        <label htmlFor={id} className="-m-2.5 grid min-h-tap w-tap shrink-0 cursor-pointer place-items-center">
          <Checkbox id={id} checked={checked} disabled={full && !checked} onCheckedChange={onToggle} />
        </label>
        <div className="min-w-0 flex-1">
          <label htmlFor={id} className="block cursor-pointer break-words font-label text-label-lg font-semibold">{location.address || 'No address'}</label>
          <p className="mt-0.5 font-body text-body-sm tabular-nums text-muted-foreground">
            <Link to="/locations/$id" params={{ id: location.id }} className="relative font-mono text-mono-sm text-link underline underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] sm:after:hidden">{location.locationId}</Link>
            {` · ${location.type} · ${plural(newSpots.length, 'new pin')}`}
          </p>
          {supports.length > 0 && <p className="mt-xs font-body text-body-sm">Supports {supports.map((request, index) => <span key={request.id}>{index > 0 && ', '}<RequestLink request={request} /></span>)}</p>}
          {openRequest && <p className="mt-xs font-body text-body-sm tabular-nums">Pestec already has <span className="font-mono text-mono-sm">{openRequest.requestNumber || 'a request'}</span> here, sent {formatDay(openRequest.sentAt.slice(0, 10))}.</p>}
        </div>
        {level && <Badge tone={levelTone(level)}>{level}</Badge>}
      </div>
      <div className="mx-lg mb-lg rounded bg-surface-container-low px-md py-sm">
        {groupByDate(newSpots.map(spot => ({ date: spot.dateObserved.slice(0, 10), spot }))).map(({ date, rows }) => (
          <div key={date} className="py-1.5">
            <h3 className="font-label text-label-sm font-semibold tabular-nums text-muted-foreground">Visited {formatDay(date) || 'on an unknown date'}</h3>
            {/* The gap keeps the 44px pencils of two pins from overlapping. */}
            <ul className="mt-xs space-y-md">
              {rows.map(({ spot }) => (
                <li key={spot.id} className="font-body text-body-sm tabular-nums">
                  {/* Only supervisors open Review. */}
                  <LoggedActivityEdits spot={spot} user={{ id: '', isSupervisor: true }}>
                    <PinSummary spot={spot} />
                  </LoggedActivityEdits>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </li>
  );
}

type BatchResult = Awaited<ReturnType<typeof sendRequestBatch>>;

function BatchDraft({ items, onItems, onBack }: { items: ReviewLocation[]; onItems: (update: (items: ReviewLocation[]) => ReviewLocation[]) => void; onBack: () => void }) {
  const bar = useToastClearance();
  // The button that opened this page is gone, so start at its title.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const queryClient = useQueryClient();
  const recipients = useQuery({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients() });
  // Nearby activity and past treatments. A batch can still be sent if they don't load.
  const map = useQuery({ queryKey: ['activityMap', 'data'], queryFn: () => getActivityMapData(), staleTime: 60_000 });
  // One key for as long as this batch is open, so sending again after a lost connection never sends it twice.
  const [batchKey] = useState(() => crypto.randomUUID());
  const [edits, setEdits] = useState<Record<string, Edits>>({});
  const [showProblems, setShowProblems] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BatchResult | null>(null);
  const unsent = result?.requests.filter(request => !request.sent) ?? [];
  const editsFor = (id: string) => edits[id] ?? noEdits;

  const send = async () => {
    const blocked = items.find(item => editProblem(item, editsFor(item.location.id)));
    if (blocked) {
      setShowProblems(true);
      toast.error(`${blocked.location.address || blocked.location.locationId}: ${editProblem(blocked, editsFor(blocked.location.id))}`);
      return;
    }
    const count = (value: string) => (value.trim() === '' ? null : Number(value));
    setSending(true);
    setError('');
    try {
      setResult(await sendRequestBatch({ data: {
        submissionKey: batchKey,
        items: items.map(item => {
          const edit = editsFor(item.location.id);
          const details = requestDetails(item, edit);
          return {
            locationRecordId: item.location.id,
            includedIds: item.newSpots.filter(spot => !edit.excludedIds.includes(spot.id)).map(spot => spot.id),
            confirmOpen: edit.confirmOpen,
            activityLevel: details.merged.activityLevel ?? edit.level ?? null,
            foodAndGarbageSources: details.food || undefined,
            harborageSitesObserved: details.harborage || undefined,
            additionalInformation: edit.additionalInformation || undefined,
            treeWellsWithActivity: count(details.treeWells),
            catchBasinsWithActivity: count(details.catchBasins),
            photoUrls: details.photoUrls,
            supportingIds: edit.supportingIds,
          };
        }),
      } }));
      window.scrollTo({ top: 0 });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send. Try again.');
    } finally {
      setSending(false);
      await Promise.all(['review', 'locations', 'activityMap', 'baiting', 'complaints', 'pestecTreatmentVisits'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Button type="button" variant="ghost" className="-ml-3 mb-sm min-h-tap font-label text-label-md" onClick={onBack} disabled={sending}>
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />All activity
      </Button>
      <header className="mb-lg">
        <h1 ref={title} tabIndex={-1} className="font-headline text-headline-md tracking-tight outline-none sm:text-headline-lg">{items.length === 1 ? 'Baiting request' : 'Baiting requests'}</h1>
        {!result && <p className="mt-xs font-body text-body-sm tabular-nums text-muted-foreground">Check {items.length === 1 ? 'this location' : `these ${items.length} locations`}, then send {items.length === 1 ? 'it' : 'them'} to Pestec.{items.length > 1 && ' Each location goes in its own email.'}</p>}
      </header>

      {result ? <BatchSent result={result} /> : (
        <>
          {recipients.isSuccess && recipients.data.length === 0 && (
            <p role="status" className="mb-lg flex items-start gap-md rounded-lg bg-warning p-lg font-body text-body-sm text-warning-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>No Pestec email is saved, so requests will be kept as Not sent. Add one in <Link to="/settings" className="font-medium underline underline-offset-2">Settings</Link> first.</span>
            </p>
          )}
          <ol className="space-y-lg">
            {items.map((item, index) => (
              <li key={item.location.id} className="rounded-lg bg-surface">
                <LocationEditor
                  item={item}
                  nearby={map.data ?? null}
                  edits={editsFor(item.location.id)}
                  position={items.length > 1 ? `Location ${index + 1} of ${items.length}` : ''}
                  problem={showProblems ? editProblem(item, editsFor(item.location.id)) : ''}
                  onEdit={next => setEdits(current => ({ ...current, [item.location.id]: { ...(current[item.location.id] ?? noEdits), ...next } }))}
                  onPoint={(spotId, treatmentPoint) => onItems(current => current.map(other => (other.location.id === item.location.id ? { ...other, newSpots: other.newSpots.map(spot => (spot.id === spotId ? { ...spot, treatmentPoint } : spot)) } : other)))}
                />
              </li>
            ))}
          </ol>
        </>
      )}

      <div ref={bar} className="fixed left-[var(--nav-rail-w,0px)] right-0 bottom-[var(--bottom-nav-h,0px)] z-30 border-t bg-surface px-lg py-md">
        <div className="mx-auto max-w-3xl">
          {error && <p role="alert" className="mb-sm font-label text-label-md font-medium text-destructive">{error}</p>}
          {result
            // The queue lists only requests Pestec has, so an unsent one is found under Requests.
            ? unsent.some(request => request.deliveryReason === 'send_failed')
              ? <Button className="min-h-tap w-full font-label text-label-lg" onClick={() => void send()} disabled={sending}>{sending ? 'Sending…' : 'Try sending again'}</Button>
              : <Button asChild className="min-h-tap w-full font-label text-label-lg">{result.sent ? <Link to="/pestec">Open Pestec results</Link> : <Link to="/baiting-requests">Open requests</Link>}</Button>
            : (
              <Button className="min-h-tap w-full font-label text-label-lg tabular-nums" onClick={() => void send()} disabled={sending}>
                {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
                {sending ? 'Sending…' : `Send ${plural(items.length, 'location')} to Pestec`}
              </Button>
            )}
        </div>
      </div>
    </div>
  );
}

export const NOT_SENT_REASON: Record<string, string> = {
  no_recipient: 'Saved, not sent: no Pestec email is saved in Settings.',
  test_inbox: 'Sent to the test address only. Nothing went to Pestec.',
  sent_not_saved: SENT_NOT_SAVED,
};

function BatchSent({ result }: { result: BatchResult }) {
  const unsent = result.requests.filter(request => !request.sent);
  const failed = unsent.filter(request => request.deliveryReason === 'send_failed').length;
  const one = result.requests.length === 1;
  const summary = result.sent
    ? one ? 'Sent to Pestec.' : `Sent to Pestec: ${result.requests.length} emails, one for each location.`
    : failed
    ? one ? 'Saved, but the email may not have gone out. Try again here, or open the request.' : `${failed} of ${result.requests.length} emails may not have gone out. Trying again sends only those.`
    : NOT_SENT_REASON[unsent[0]!.deliveryReason] ?? 'Saved, not sent. Open the request to see why.';
  return (
    <div className="rounded-lg bg-surface" role="status">
      <p className="flex items-start gap-md p-lg font-body text-body-sm font-medium tabular-nums">
        {result.sent ? <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> : <AlertTriangle className="h-5 w-5 shrink-0 text-warning-foreground" aria-hidden="true" />}
        {summary}
      </p>
      <ul className="divide-y border-t">
        {result.requests.map(request => (
          <li key={request.id} className="px-lg py-md font-body text-body-sm">
            <Link to="/baiting-requests/$id" params={{ id: request.id }} className="font-mono text-mono-sm font-semibold tabular-nums text-link underline underline-offset-2">{request.requestNumber || 'Baiting request'}</Link>
            {!one && !result.sent && <span className="font-medium"> · {request.sent ? 'Sent' : 'Not sent'}</span>}
            <p className="break-words">{request.address}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LocationEditor({ item, nearby, edits, position, problem, onEdit, onPoint }: {
  item: ReviewLocation;
  /** Null until it loads. */
  nearby: ActivityMapPayload | null;
  edits: Edits;
  position: string;
  problem: string;
  onEdit: (next: Partial<Edits>) => void;
  onPoint: (spotId: string, point: TreatmentPoint) => void;
}) {
  const { location, openRequest } = item;
  const details = requestDetails(item, edits);
  const { merged } = details;
  const hasMosquitoes = [...item.newSpots, ...item.sentSpots].some(spot => spot.pests.includes('Mosquitoes') || parseCatchBasinNotes(spot.otherActivity).mosquitoLarvaeInCatchBasin);
  const level = merged.activityLevel ?? edits.level;
  const point = location.latitude === null || location.longitude === null ? null : mainPoint({ latitude: location.latitude, longitude: location.longitude }, details.spots);
  const bait = nearby && point ? recentlyBaited(nearby.pestec ?? [], point, RECENT_BAIT_FEET, nearby.today) : '';
  const id = (name: string) => `${name}-${location.id}`;
  const isNew = useMemo(() => new Map(item.newSpots.map(spot => [spot.id, spot])), [item.newSpots]);
  const savePoint = async (spotId: string, point: TreatmentPoint) => {
    try {
      await setTreatmentPoint({ data: { activityId: spotId, treatmentPoint: point } });
      onPoint(spotId, point);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save that change.');
    }
  };

  return (
    <div className="space-y-4 p-lg sm:p-xl">
      <div className="flex items-start justify-between gap-md">
        <div className="min-w-0">
          {position && <p className="font-label text-label-sm tabular-nums text-muted-foreground">{position}</p>}
          <h2 className="break-words font-headline text-headline-sm">{location.address || 'No address'}</h2>
          <p className="font-body text-body-sm tabular-nums text-muted-foreground">
            <Link to="/locations/$id" params={{ id: location.id }} className="relative font-mono text-mono-sm text-link underline underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] sm:after:hidden">{location.locationId}</Link>
            {[location.crossStreet ? `near ${location.crossStreet}` : '', location.zipCode].filter(Boolean).map(value => ` · ${value}`).join('')}
          </p>
        </div>
        {level && <LevelText level={level} noun="overall" className="shrink-0" />}
      </div>

      {openRequest && (
        <label htmlFor={id('confirm')} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg bg-warning p-3 text-sm text-warning-foreground">
          <Checkbox id={id('confirm')} className="mt-px bg-card" checked={edits.confirmOpen} onCheckedChange={next => onEdit({ confirmOpen: next === true })} />
          <span>Pestec already has {openRequest.requestNumber || 'a request'} here, sent {formatDay(openRequest.sentAt.slice(0, 10))}, and hasn’t finished it. Send another request anyway.</span>
        </label>
      )}

      {bait && (
        <p role="status" className="flex items-start gap-3 rounded-lg bg-warning p-3 text-sm text-warning-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Pestec baited here on {formatDay(bait)}. You can still send this.
        </p>
      )}

      <fieldset className="min-w-0">
        <legend className="mb-1 text-sm font-semibold">Activity at this location</legend>
        <p className="mb-2 text-xs text-muted-foreground">{hasMosquitoes
            ? 'Pestec gets this activity by visit date, without mosquitoes, staff notes or technician names. Larvae in a catch basin go in a separate report, under Treatment failures.'
            : 'Pestec gets all of it by visit date, without the staff notes and technician names.'} Choose what they should treat at each new pin.</p>
        <ActivityTable
          label={`Activity at ${location.address || location.locationId}`}
          rows={[...newestFirst(item.newSpots), ...newestFirst(item.sentSpots)].map(spot => ({
            ...activityRow(spot),
            id: spot.id,
            technicianName: spot.technicianName,
            pestDetails: spot.pestDetails,
            staffNote: spot.details,
            gaps: isNew.has(spot.id) ? reportGaps(spot) : '',
            treat: spot.treatmentPoint,
            tag: !isNew.has(spot.id) ? 'Sent before' : spot.supports.length ? `Supports ${spot.supports.map(request => request.requestNumber || 'a request').join(', ')}` : undefined,
          }))}
          include={row => {
            if (!isNew.has(row.id)) return null;
            const checked = !edits.excludedIds.includes(row.id);
            return (
              <label htmlFor={id(row.id)} className="grid min-h-tap w-tap cursor-pointer place-items-center">
                <span className="sr-only">Include {row.activity}, {row.address}</span>
                <Checkbox id={id(row.id)} checked={checked} onCheckedChange={() => onEdit({ excludedIds: checked ? [...edits.excludedIds, row.id] : edits.excludedIds.filter(other => other !== row.id) })} />
              </label>
            );
          }}
          treat={row => (isNew.has(row.id) ? (
            <TreatmentPointSelect label={`What to treat: ${row.activity}, ${row.address}`} value={isNew.get(row.id)?.treatmentPoint ?? ''} onChange={point => void savePoint(row.id, point)} />
          ) : undefined)}
        />
      </fieldset>

      {!merged.activityLevel && (
        <Field label="Overall level (optional)" hint="No level was logged for this activity.">
          <ChoiceChips name="Overall level" options={SIGN_LEVELS} columns={3} value={edits.level} onChange={next => onEdit({ level: next })} />
        </Field>
      )}

      {merged.photos.length > 0 && <PhotoChoice photos={merged.photos} chosen={details.photoUrls} max={MAX_REQUEST_PHOTOS} onChange={photoUrls => onEdit({ photoUrls })} />}

      {nearby && point && (
        <details className="group rounded-lg border">
          <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-sm px-md font-label text-label-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-1.5 tabular-nums">
              Add nearby activity (optional){edits.supportingIds.length > 0 && `: ${edits.supportingIds.length}`}
              <RichTooltip title="Supporting activity" description="Backs this request with nearby pins. Pestec sees only the count and highest level; those pins remain in Review." label="About supporting activity" />
            </span>
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-md border-t p-md">
            <p className="font-label text-label-sm text-muted-foreground">Activity at other locations that backs this request. Pestec sees how many there are and the highest level. It stays in Review.</p>
            {nearby.truncated.areas && <p className="font-label text-label-sm text-muted-foreground">There is more activity than the map can load, so older activity may be missing here.</p>}
            <SupportingActivityPicker areas={nearby.areas.filter(area => area.locationRecordId !== location.id)} center={point} today={nearby.today} value={edits.supportingIds} onChange={supportingIds => onEdit({ supportingIds })} />
          </div>
        </details>
      )}

      <StaffNotes complaintIds={details.spots.flatMap(spot => spot.complaintIds)} />

      <details className="group rounded-lg border">
        <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-sm px-md font-label text-label-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          Message and details for Pestec (optional)
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="space-y-4 border-t p-3">
          <p className="text-xs text-muted-foreground">Pestec sees all of this. Leave out names and contact details.</p>
          <Field label="Message to Pestec" htmlFor={id('info')}><Textarea id={id('info')} rows={3} className={fieldTextareaClass} maxLength={5000} value={edits.additionalInformation ?? ''} onChange={event => onEdit({ additionalInformation: event.target.value })} /></Field>
          <Field label="Food or garbage sources" htmlFor={id('food')}><Textarea id={id('food')} rows={2} className={fieldTextareaClass} maxLength={5000} value={details.food} onChange={event => onEdit({ foodAndGarbageSources: event.target.value })} /></Field>
          <Field label="Harborage sites" htmlFor={id('harborage')}><Textarea id={id('harborage')} rows={2} className={fieldTextareaClass} maxLength={5000} value={details.harborage} onChange={event => onEdit({ harborageSitesObserved: event.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tree wells" htmlFor={id('wells')}><Input id={id('wells')} inputMode="numeric" className={fieldInputClass} value={details.treeWells} onChange={event => onEdit({ treeWells: event.target.value })} /></Field>
            <Field label="Catch basins" htmlFor={id('basins')}><Input id={id('basins')} inputMode="numeric" className={fieldInputClass} value={details.catchBasins} onChange={event => onEdit({ catchBasins: event.target.value })} /></Field>
          </div>
          {details.spots.length > 1 && <p className="text-xs text-muted-foreground">Counts are added up across pins. Lower them if the same ones were logged twice.</p>}
        </div>
      </details>

      {problem && <p role="alert" className="text-sm font-medium text-destructive">{problem}</p>}
    </div>
  );
}

export function PhotoChoice({ photos, chosen, max, onChange }: { photos: MergedActivity['photos']; chosen: string[]; max: number; onChange: (urls: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
        <span>Photos for Pestec ({chosen.length} of {max})</span>
        <RichTooltip title="3-photo email limit" description="Pestec emails include up to 3 selected photos. Unselected photos aren’t deleted and stay attached to the activity record." label="About photo email limit" />
      </legend>
      <ul className="flex flex-wrap gap-2">
        {photos.map((photo, index) => {
          const picked = chosen.includes(photo.url);
          return (
            <li key={photo.url}>
              <PlainTooltip
                label={!picked && chosen.length >= max ? `Max ${max} photos selected` : 'Toggle photo'}
                wrapDisabled={!picked && chosen.length >= max}
              >
                <button
                  type="button"
                  aria-pressed={picked}
                  aria-label={`Photo ${index + 1}: ${photo.filename}`}
                  disabled={!picked && chosen.length >= max}
                  onClick={() => onChange(picked ? chosen.filter(url => url !== photo.url) : [...chosen, photo.url])}
                  className={`relative block overflow-hidden rounded-lg border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${picked ? 'border-primary' : 'border-border'}`}
                >
                  <img src={photo.url} alt="" className="h-20 w-20 object-cover" />
                  {picked && <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="h-3.5 w-3.5" aria-hidden="true" /></span>}
                </button>
              </PlainTooltip>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
