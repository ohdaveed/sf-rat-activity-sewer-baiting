import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { EmptyState } from '@project/components/ui/empty-state';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Checkbox } from '@project/components/ui/checkbox';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { Disclosure } from '@project/components/ui/disclosure';
import { canChangeTreatment, highestLevel } from '../lib/activity-groups';
import { activityRow, sfTime, sfTimeOn } from '../lib/activity-row';
import { formatDay } from '../lib/dates';
import { kindOfType, locationPestecState, SAVED_LOCATION_TYPES, treatmentPointLabel, type LocationSummary, type TreatmentPoint } from '../lib/locations';
import { archiveLocation, getLocation, mergeLocation, setInspectionNumber, setTreatmentPoint, updateLocation } from '../lib/locations.functions';
import { idText } from '../lib/structure-ids';
import { locationIds } from '../lib/locations-list';
import { isMissingRecord } from '../lib/missing-record';
import { directionsFromHere } from '../lib/directions-from-here';
import { directionsUrl, googleMapsUrl } from '../lib/map-pins';
import { complaintStatusLabel, complaintStatusTone, levelTone, pestecStatusLabel, pestecTone, requestStatusTone, someBaited } from '../lib/status';
import { AddressLink } from './AddressLink';
import { BackLink, LOCATIONS } from './BackLink';
import { RecordProblem } from './RecordProblem';
import { ActivityTable, TreatmentPointSelect } from './ActivityTable';
import { AssignLocation, LocationRadios, nearbyOption } from './LocationChoice';
import { LocationPicker } from './LocationPicker';
import { hasMapPin, PinMap } from './PinMap';
import { LoggedActivityEdits } from './LoggedActivityDialog';
import { PlainTooltip } from './PlainTooltip';
import { RichTooltip } from './RichTooltip';
import { PESTEC_STATE_TITLE } from './queue-pestec';
import { ChoiceChips, Field, fieldInputClass, fieldTextareaClass } from './field-controls';

type Details = Awaited<ReturnType<typeof getLocation>>;
const message = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/** Everything known about one location. */
export function LocationDetail({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const details = useQuery({ queryKey: ['locations', 'detail', id], queryFn: () => getLocation({ data: { id } }), staleTime: 30_000, retry: (count, error) => !isMissingRecord(error) && count < 2 });
  const [editing, setEditing] = useState(false);
  const refresh = () => Promise.all(['locations', 'review', 'complaints', 'activityMap'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));

  const back = <BackLink record={`/locations/${id}`} fallback={LOCATIONS} className="mb-2" />;
  if (details.isPending) return <div className="mx-auto max-w-[920px]">{back}<Loading label="Loading location"><Skeleton className="h-64" /></Loading></div>;
  if (details.isError) return <RecordProblem kind="location" error={details.error} onRetry={() => void details.refetch()} />;
  const { data } = details;
  const { location } = data;
  const ids = locationIds(location);
  const pinned = hasMapPin(location.latitude, location.longitude);
  const onStreet = location.kind === 'Street spot';
  const otherAddresses = data.otherNearbyAddresses.split('\n').filter(line => line.trim());
  const hasAddresses = data.linked.length > 0 || otherAddresses.length > 0;
  const complaints = onStreet ? [...data.complaints, ...data.related] : data.complaints;
  // A part with nothing in it has no heading of its own. One line under the rest names them all.
  const nothingIn = [
    onStreet && !hasAddresses && 'nearby addresses',
    !complaints.length && (onStreet ? 'related complaints' : 'complaints'),
    !data.inspections.length && 'visits',
    !data.requests.length && 'baiting requests',
  ].filter(part => part !== false);
  const around = hasAddresses || complaints.length > 0;
  const work = data.inspections.length > 0 || data.requests.length > 0;
  const setArchived = async (archived: boolean) => {
    try {
      await archiveLocation({ data: { id: location.id, archived } });
      await refresh();
      toast.success(archived ? 'Location archived.' : 'Location restored.');
    } catch (error) { toast.error(message(error, 'Could not save that change.')); }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div>
        {back}
        <header className="rounded-lg border bg-surface p-lg sm:p-xl">
          {/* On a phone the map comes right under the address. On a wider screen it moves to the left of the text. */}
          <div className={pinned ? 'md:grid md:grid-cols-[280px_1fr] md:grid-rows-[auto_1fr] md:items-start md:gap-x-lg' : undefined}>
            <div className="min-w-0 md:col-start-2">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-mono-sm font-semibold tabular-nums text-primary">
                {ids.appId && <span>{ids.appId}</span>}
                {ids.legacyId && <span className="font-medium text-muted-foreground">{ids.appId ? '· ' : ''}Legacy ID {ids.legacyId}</span>}
                {data.archived && <span>{ids.appId || ids.legacyId ? '· ' : ''}Archived</span>}
              </p>
              <h1 className="mt-1 break-words font-headline text-headline-md tracking-tight sm:text-headline-lg">{location.address || 'No address'}</h1>
              <p className="mt-1 font-body text-body-sm tabular-nums text-muted-foreground">{[location.type, location.crossStreet ? `Near ${location.crossStreet}` : '', location.zipCode, location.blockLot ? `block/lot ${location.blockLot}` : ''].filter(Boolean).join(' · ')}</p>
            </div>
            {pinned && (
              <PinMap className="mt-md md:col-start-1 md:row-span-2 md:row-start-1 md:mt-0 md:h-64" latitude={location.latitude!} longitude={location.longitude!} label={`Map of the area around ${location.address || 'this location'}`} />
            )}
            <div className="min-w-0 md:col-start-2">
              {pinned
                ? (
                  <p className="mt-sm flex flex-wrap items-center gap-md font-label text-label-md">
                    <a className="inline-flex min-h-tap items-center text-link underline underline-offset-2" href={googleMapsUrl(location.latitude!, location.longitude!)} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
                    <a className="inline-flex min-h-tap items-center text-link underline underline-offset-2" href={directionsUrl(location.latitude!, location.longitude!)} onClick={directionsFromHere} target="_blank" rel="noopener noreferrer">Get directions</a>
                  </p>
                )
                : <EmptyState align="start" className="mt-md">No pin yet, so there is no map to show. Add one before sending a baiting request.</EmptyState>}
              {!data.canEdit && <p className="mt-sm font-body text-body-sm text-muted-foreground">{!data.archived ? 'To correct this location, ask a supervisor.' : data.isSupervisor ? 'To correct this location, restore it first.' : 'This location is archived. Ask a supervisor to restore it before correcting it.'}</p>}
              <div className="mt-lg flex flex-wrap gap-sm">
                {data.canEdit && <Button variant="outline" className="min-h-tap font-label text-label-md" aria-expanded={editing} onClick={() => setEditing(!editing)}><Pencil className="mr-2 h-4 w-4" aria-hidden="true" />{editing ? 'Close editing' : 'Edit location'}</Button>}
                {data.isSupervisor && !data.archived && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild><Button variant="ghost" className="min-h-tap font-label text-label-md"><Archive className="mr-2 h-4 w-4" aria-hidden="true" />Archive</Button></AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader><AlertDialogTitle>Archive this location?</AlertDialogTitle><AlertDialogDescription>It leaves the Locations list and is no longer offered for new activity. Its history stays, and a supervisor can restore it from this page.</AlertDialogDescription></AlertDialogHeader>
                      <AlertDialogFooter><AlertDialogCancel>Keep active</AlertDialogCancel><AlertDialogAction onClick={() => void setArchived(true)}>Archive location</AlertDialogAction></AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
                {data.isSupervisor && data.archived && <Button variant="outline" className="min-h-tap font-label text-label-md" onClick={() => void setArchived(false)}><ArchiveRestore className="mr-2 h-4 w-4" aria-hidden="true" />Restore</Button>}
              </div>
            </div>
          </div>
        </header>
      </div>

      {editing && data.canEdit && <EditLocation data={data} onSaved={async () => { await refresh(); setEditing(false); }} />}

      {/* From 840px: visits and requests at the left, what is around the location at the right. On a phone, one column in reading order. */}
      {(around || work) && <div className="grid items-start gap-xl min-[840px]:grid-cols-12">
        {around && <div className={`min-w-0 space-y-6 ${work ? 'min-[840px]:order-2 min-[840px]:col-span-5' : 'min-[840px]:col-span-12'}`}>
          {onStreet && hasAddresses && (
            <Section title="Nearby addresses">
              <ul className="divide-y rounded-lg border bg-surface">
                {data.linked.map(item => <LocationLink key={item.id} location={item} />)}
                {otherAddresses.map(line => <li key={line} className="px-lg py-md font-body text-body-sm">{line}</li>)}
              </ul>
            </Section>
          )}
          {location.kind === 'Property' && data.linked.length > 0 && (
            <Section title="Street locations nearby">
              <ul className="divide-y rounded-lg border bg-surface">{data.linked.map(item => <LocationLink key={item.id} location={item} />)}</ul>
            </Section>
          )}

          {complaints.length > 0 && (!onStreet
            ? <Section title={`Complaints (${complaints.length})`}><Complaints items={complaints} /></Section>
            : (
              <Section
                title={(
                  <span className="inline-flex items-center gap-1.5">
                    {`Related complaints (${complaints.length})`}
                    <RichTooltip
                      title="Related complaints"
                      description="Complaints logged at linked property addresses within 500 feet of this location."
                      label="About related complaints"
                    />
                  </span>
                )}
                hint="From the nearby addresses."
              >
                <Complaints items={complaints} />
              </Section>
            ))}
        </div>}

        {work && <div className={`min-w-0 space-y-6 ${around ? 'min-[840px]:col-span-7' : 'min-[840px]:col-span-12'}`}>
          {data.inspections.length > 0 && <Section title={`Visits (${data.inspections.length})`}>
            <ol className="space-y-3">{data.inspections.map(inspection => <li key={inspection.id}><Inspection inspection={inspection} user={{ id: data.userId, isSupervisor: data.isSupervisor }} /></li>)}</ol>
          </Section>}

          {data.requests.length > 0 && <Section title={`Baiting requests (${data.requests.length})`}>
            <ul className="divide-y rounded-lg border bg-surface">
              {data.requests.map(request => {
                const state = locationPestecState(request);
                return (
                  <li key={request.id} className="px-lg py-md font-body text-body-sm">
                    <div className="flex flex-wrap items-center justify-between gap-sm">
                      <Link to="/baiting-requests/$id" params={{ id: request.id }} className="inline-flex min-h-tap items-center font-mono text-mono-sm font-semibold tabular-nums text-link underline underline-offset-2">{request.requestNumber || 'Baiting request'}</Link>
                      {state ? (
                        <RichTooltip
                          title={state}
                          description={PESTEC_STATE_TITLE[state]}
                          action={{ label: 'Open request', to: `/baiting-requests/${request.id}` }}
                        >
                          <button
                            type="button"
                            onClick={e => e.stopPropagation()}
                            className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Badge tone={pestecTone(state)}>{pestecStatusLabel(state, someBaited(request.visits))}</Badge>
                          </button>
                        </RichTooltip>
                      ) : (
                        <Badge tone={requestStatusTone(request.status, true)}>{request.status}</Badge>
                      )}
                    </div>
                    <p className="tabular-nums text-muted-foreground">{request.sentAt ? `Sent ${formatDay(request.sentAt.slice(0, 10))}` : 'Not sent'}</p>
                    {request.visits.map(visit => (
                      <div key={visit.id} className="mt-sm rounded bg-muted/50 p-md">
                        <p className="font-label text-label-md font-semibold tabular-nums">Treatment visit {formatDay(visit.dateResponded)}</p>
                        <ul className="mt-1 text-muted-foreground">
                          {visit.locations.map(item => <li key={item.id}>{[treatmentPointLabel(item.structureType), idText(item), item.treated, item.baitProduct].filter(Boolean).join(' · ')}</li>)}
                        </ul>
                      </div>
                    ))}
                  </li>
                );
              })}
            </ul>
          </Section>}
        </div>}
      </div>}

      {nothingIn.length > 0 && (
        <p className="break-words font-body text-body-sm text-muted-foreground">
          No {nothingIn.length > 1 ? `${nothingIn.slice(0, -1).join(', ')} or ` : ''}{nothingIn.at(-1)} yet.{nothingIn[0] === 'nearby addresses' && data.canEdit && ' Use Edit location to add addresses.'}
        </p>
      )}

      {data.isSupervisor && !data.archived && <MergeLocation data={data} onMerged={refresh} />}
    </div>
  );
}

function Section({ title, hint, children }: { title: React.ReactNode; hint?: string; children: React.ReactNode }) {
  return <section><h2 className="mb-sm font-headline text-headline-sm tabular-nums">{title}{hint && <span className="ml-2 font-body text-body-sm font-normal text-muted-foreground">{hint}</span>}</h2>{children}</section>;
}

function LocationLink({ location }: { location: LocationSummary }) {
  return (
    <li className="relative px-lg py-sm font-body text-body-sm hover:bg-muted/60">
      <AddressLink to="/locations/$id" recordId={location.id} also={location.locationId} wholeRow>{location.address || 'No address'}</AddressLink>
      <span className="block font-mono text-mono-sm tabular-nums text-muted-foreground">{location.locationId}</span>
    </li>
  );
}

function Complaints({ items }: { items: Details['complaints'] }) {
  return (
    <ul className="divide-y rounded-lg border bg-surface">
      {items.map(item => (
        <li key={item.id} className="relative flex min-h-[56px] items-center justify-between gap-md px-lg py-sm font-body text-body-sm hover:bg-muted/60">
            <div className="min-w-0">
              <AddressLink to="/complaints/$id" recordId={item.id} also={item.complaintId} wholeRow>{[item.address || 'No address', item.unitNumber && `unit ${item.unitNumber}`].filter(Boolean).join(', ')}</AddressLink>
              <span className="block break-words tabular-nums text-muted-foreground"><span className="font-mono text-mono-sm">{item.complaintId}</span>{item.dateReceived && ` · Received ${formatDay(item.dateReceived)}`}</span>
            </div>
            <Badge tone={complaintStatusTone(item.status, item.archived)}>{item.archived ? 'Archived' : complaintStatusLabel(item.status)}</Badge>
        </li>
      ))}
    </ul>
  );
}

function Inspection({ inspection, user }: { inspection: Details['inspections'][number]; user: { id: string; isSupervisor: boolean } }) {
  const queryClient = useQueryClient();
  const [number, setNumber] = useState(inspection.externalNumber);
  const found = inspection.activity.filter(spot => !spot.noActivity);
  const level = highestLevel(found.map(spot => spot.activityLevel));
  const movable = found.filter(spot => spot.state === 'unsent');
  const saveNumber = async () => {
    try {
      await setInspectionNumber({ data: { inspectionId: inspection.id, externalNumber: number.trim() } });
      await queryClient.invalidateQueries({ queryKey: ['locations', 'detail'] });
      toast.success('Inspection number saved.');
    } catch (error) { toast.error(message(error, 'Could not save the inspection number.')); }
  };
  const savePoint = async (activityId: string, treatmentPoint: TreatmentPoint) => {
    try {
      await setTreatmentPoint({ data: { activityId, treatmentPoint } });
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['locations'] }), queryClient.invalidateQueries({ queryKey: ['review'] })]);
      toast.success('Saved.');
    } catch (error) { toast.error(message(error, 'Could not save that change.')); }
  };
  const inputId = `inspection-${inspection.id}`;
  return (
    <article className="min-w-0 rounded-lg border bg-surface p-lg">
      <div className="flex items-start justify-between gap-md">
        <div>
          <h3 className="font-label text-label-lg font-semibold tabular-nums">{[formatDay(inspection.date), sfTime(inspection.at)].filter(Boolean).join(', ')}</h3>
          <p className="font-body text-body-sm text-muted-foreground">{inspection.technicianName}{found.length ? '' : ' · No activity found'}</p>
        </div>
        {level && <Badge tone={levelTone(level)}>{level}</Badge>}
      </div>
      {found.length > 0 && (
        <div className="mt-3">
          <ActivityTable
            label={`Activity on ${formatDay(inspection.date)}`}
            treat={row => {
              const spot = movable.find(item => item.id === row.id);
              return spot && canChangeTreatment(spot, user)
                ? <TreatmentPointSelect label={`What to treat: ${row.activity}, ${row.address}`} value={spot.treatmentPoint} onChange={point => void savePoint(spot.id, point)} />
                : undefined;
            }}
            edits={(row, line) => {
              const spot = found.find(item => item.id === row.id);
              return spot ? <LoggedActivityEdits spot={spot} user={user}>{line}</LoggedActivityEdits> : line;
            }}
            rows={found.map(spot => ({ ...activityRow(spot), id: spot.id, technicianName: spot.technicianName, pestDetails: spot.pestDetails, staffNote: spot.details, treat: spot.treatmentPoint, tag: spot.state === 'sent' ? 'Sent to Pestec' : spot.state === 'in_request' ? 'On a request' : spot.coveredBy ? `Covered by ${spot.coveredBy.requestNumber || 'a request'}` : undefined }))}
          />
        </div>
      )}
      {!inspection.canNumber && inspection.externalNumber && <p className="mt-md font-body text-body-sm">Inspection number: <span className="font-mono text-mono-sm font-medium tabular-nums">{inspection.externalNumber}</span></p>}
      {inspection.canNumber && <div className="mt-md flex flex-wrap items-end gap-sm">
        <Field label="Inspection number (optional)" htmlFor={inputId} hint="From the inspections database."><Input id={inputId} className={fieldInputClass} maxLength={60} value={number} onChange={event => setNumber(event.target.value)} /></Field>
        {number.trim() !== inspection.externalNumber && <Button className="min-h-tap font-label text-label-md" onClick={() => void saveNumber()}>Save number</Button>}
      </div>}
      {movable.length > 0 && (
        <Disclosure className="mt-md" bodyClassName="space-y-5" label="Move activity to another location">
            {movable.map(spot => <div key={spot.id}><p className="mb-sm font-body text-body-sm tabular-nums text-muted-foreground">{[sfTimeOn(spot.dateObserved, spot.loggedAt), activityRow(spot).activity, spot.location].filter(Boolean).join(' · ')}</p><AssignLocation spot={spot} /></div>)}
        </Disclosure>
      )}
    </article>
  );
}

function EditLocation({ data, onSaved }: { data: Details; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState(() => ({
    // Kept from when the form opened. After a merge, `data` is the other location, and these answers aren't about it.
    id: data.location.id,
    type: data.location.type, address: data.location.address, crossStreet: data.location.crossStreet, zipCode: data.location.zipCode, blockLot: data.location.blockLot,
    latitude: data.location.latitude, longitude: data.location.longitude, nearbyIds: data.location.kind === 'Street spot' ? data.linked.map(item => item.id) : [], otherNearbyAddresses: data.otherNearbyAddresses,
  }));
  const [saving, setSaving] = useState(false);
  const change = (next: Partial<typeof form>) => setForm(current => ({ ...current, ...next }));
  const onStreet = kindOfType(form.type) === 'Street spot';
  const candidates = [...data.linked.filter(item => item.kind === 'Property'), ...data.suggested];
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await updateLocation({ data: { ...form, kind: kindOfType(form.type) } });
      await onSaved();
      toast.success('Location saved.');
    } catch (error) { toast.error(message(error, 'Could not save this location.')); } finally { setSaving(false); }
  };
  return (
    <form onSubmit={event => void save(event)} className="space-y-4 rounded-lg border bg-surface p-lg sm:p-xl" aria-label="Edit location">
      <Field label="Type"><ChoiceChips name="Type" options={SAVED_LOCATION_TYPES} value={form.type} onChange={type => change({ type })} /></Field>
      <LocationPicker value={form} hint="Tap the map or drag the pin to correct it." onChange={point => change({ latitude: point.latitude, longitude: point.longitude, address: point.address || form.address, crossStreet: point.crossStreet || form.crossStreet, zipCode: point.zipCode || form.zipCode })} />
      <Field label="Address" htmlFor="edit-address"><Input id="edit-address" required className={fieldInputClass} maxLength={300} value={form.address} onChange={event => change({ address: event.target.value })} /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Cross street" htmlFor="edit-cross"><Input id="edit-cross" className={fieldInputClass} maxLength={200} value={form.crossStreet} onChange={event => change({ crossStreet: event.target.value })} /></Field>
        <Field label="ZIP code" htmlFor="edit-zip"><Input id="edit-zip" className={fieldInputClass} maxLength={20} value={form.zipCode} onChange={event => change({ zipCode: event.target.value })} /></Field>
        <Field label="Block/lot" htmlFor="edit-lot"><Input id="edit-lot" className={fieldInputClass} maxLength={60} value={form.blockLot} onChange={event => change({ blockLot: event.target.value })} /></Field>
      </div>
      {onStreet && (
        <>
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">Nearby addresses</legend>
            <p className="mb-1.5 text-xs text-muted-foreground">Pestec sees these addresses. Complaints there show on this page as related.</p>
            {candidates.length ? (
              <ul className="divide-y rounded-lg border">
                {candidates.map(item => (
                  <li key={item.id}>
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                      <Checkbox checked={form.nearbyIds.includes(item.id)} onCheckedChange={next => change({ nearbyIds: next === true ? [...form.nearbyIds, item.id] : form.nearbyIds.filter(other => other !== item.id) })} />
                      <span className="min-w-0 break-words">{item.address} <span className="font-mono text-mono-sm tabular-nums text-muted-foreground">{item.locationId}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No properties within 500 feet are in the app yet.</p>}
          </fieldset>
          <Field label="Other nearby addresses" htmlFor="edit-other" hint="One per line. Pestec sees these. Leave out names and contact details."><Textarea id="edit-other" rows={3} className={fieldTextareaClass} maxLength={2000} value={form.otherNearbyAddresses} onChange={event => change({ otherNearbyAddresses: event.target.value })} /></Field>
        </>
      )}
      <Button type="submit" className="min-h-tap font-label text-label-md" disabled={saving}>{saving ? 'Saving…' : 'Save location'}</Button>
    </form>
  );
}

/** For two locations that turned out to be the same place. */
function MergeLocation({ data, onMerged }: { data: Details; onMerged: () => Promise<unknown> }) {
  const [into, setInto] = useState('');
  const options = data.nearby.map(nearbyOption);
  const target = options.find(option => option.value === into);
  const merge = async () => {
    try {
      const result = await mergeLocation({ data: { fromId: data.location.id, intoId: into.slice(3) } });
      await onMerged();
      toast.success(`Merged into ${result.locationId}.`);
    } catch (error) { toast.error(message(error, 'Could not merge these locations.')); }
  };
  if (!options.length) return null;
  return (
    <Disclosure rowClassName="px-lg" bodyClassName="space-y-md p-lg" label="Same as another location? Merge them">
        <LocationRadios name="merge" legend="Move everything here to" options={options} value={into} onChange={setInto} />
        <AlertDialog>
          <PlainTooltip label="Select a location above to merge" disabled={Boolean(target)} wrapDisabled>
            <AlertDialogTrigger asChild><Button variant="outline" className="min-h-tap font-label text-label-md" disabled={!target}>Merge</Button></AlertDialogTrigger>
          </PlainTooltip>
          <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>Merge into {target?.title}?</AlertDialogTitle><AlertDialogDescription>All complaints, visits and requests at {data.location.address || data.location.locationId} move to that location. Links to {data.location.locationId} will open it. This can’t be undone.</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => void merge()}>Merge locations</AlertDialogAction></AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
    </Disclosure>
  );
}
