import { useRef, useState, useEffect } from 'react';
import { ArrowLeft, Loader2, MapPin, Save } from 'lucide-react';
import { useToastClearance } from '@project/components/hooks/use-toast-clearance';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { DatePicker } from '@project/components/ui/date-picker';
import { Input } from '@project/components/ui/input';
import { TextField } from '@project/components/ui/text-field';
import { Textarea } from '@project/components/ui/textarea';
import { toast } from 'sonner';
import { editComplaintDetails } from '../lib/case-file.functions';
import {
  COMPLAINT_TYPES,
  LOCATION_TYPES,
  METHODS_RECEIVED,
  complaintNeedsPin,
  detailsForNewPin,
  type PinDetails,
} from '../lib/case-file-logic';
import { lookupCrossStreet, lookupLocationDetails } from '../lib/location.functions';
import type { ComplaintSummary } from '../lib/reports.types';
import { LocationPicker } from './LocationPicker';
import { useUnsavedChanges } from './UnsavedChanges';

/** A little longer than the city's own lookups wait. */
const LOOKUP_WAIT_MS = 15_000;

const toDate = (value: string) => (value ? new Date(`${value}T12:00:00`) : undefined);
const dateValue = (value?: Date) => (value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : '');

type FieldId = 'edit-address' | 'edit-location-type' | 'edit-details';

/** The first answer still needed before saving, and the field that needs it. */
export function editProblem(answers: { address: string; locationType: string; complaintDetails: string }): { field: FieldId; message: string } | null {
  if (!answers.address.trim()) return { field: 'edit-address', message: 'Enter the complaint street address or intersection.' };
  if (!answers.locationType) return { field: 'edit-location-type', message: 'Choose a location type.' };
  if (!answers.complaintDetails.trim()) return { field: 'edit-details', message: 'Enter complaint details.' };
  return null;
}

export function ComplaintEditForm({
  complaint,
  onCancel,
  onSaved,
}: {
  complaint: ComplaintSummary;
  onCancel: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [address, setAddress] = useState(complaint.address);
  const [crossStreet, setCrossStreet] = useState(complaint.crossStreet);
  const [unitNumber, setUnitNumber] = useState(complaint.unitNumber);
  const [zipCode, setZipCode] = useState(complaint.zipCode);
  const [blockLot, setBlockLot] = useState(complaint.blockLot);
  const [censusTract, setCensusTract] = useState(complaint.censusTract);
  const [latitude, setLatitude] = useState<number | null>(complaint.latitude);
  const [longitude, setLongitude] = useState<number | null>(complaint.longitude);
  const [caseNumber, setCaseNumber] = useState(complaint.caseNumber);
  const [locationId, setLocationId] = useState(complaint.locationId);
  const [dateReceived, setDateReceived] = useState(complaint.dateReceived);
  const [locationType, setLocationType] = useState<(typeof LOCATION_TYPES)[number] | ''>(
    (LOCATION_TYPES as readonly string[]).includes(complaint.locationType)
      ? (complaint.locationType as (typeof LOCATION_TYPES)[number])
      : '',
  );
  const [complaintType, setComplaintType] = useState<string>(
    (COMPLAINT_TYPES as readonly string[]).includes(complaint.complaintType) ? complaint.complaintType : '',
  );
  const [methodReceived, setMethodReceived] = useState<string>(
    (METHODS_RECEIVED as readonly string[]).includes(complaint.methodReceived) ? complaint.methodReceived : '',
  );
  const [facilityName, setFacilityName] = useState(complaint.facilityName);
  const [facilityWebsite, setFacilityWebsite] = useState(complaint.facilityWebsite);
  const [facilityOwnership, setFacilityOwnership] = useState(complaint.facilityOwnership);
  const [facilityContactName, setFacilityContactName] = useState(complaint.facilityContactName);
  const [facilityContactPhone, setFacilityContactPhone] = useState(complaint.facilityContactPhone);
  const [facilityContactEmail, setFacilityContactEmail] = useState(complaint.facilityContactEmail);
  const [complaintDetails, setComplaintDetails] = useState(complaint.complaintDetails);
  const [error, setError] = useState<{ field?: FieldId; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const answers = JSON.stringify([
    address, crossStreet, unitNumber, zipCode, blockLot, censusTract, latitude, longitude, caseNumber, locationId, dateReceived, locationType, complaintType,
    methodReceived, facilityName, facilityWebsite, facilityOwnership, facilityContactName, facilityContactPhone, facilityContactEmail, complaintDetails,
  ]);
  const [opened] = useState(answers);
  const [dateHalfTyped, setDateHalfTyped] = useState(false);
  const { cancel, saved, dialog } = useUnsavedChanges(dateHalfTyped || answers !== opened, onCancel);
  const bar = useToastClearance();

  const lookupSeq = useRef(0);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupMessage, setLookupMessage] = useState('');
  /** Pin details typed on this form. A new pin leaves them alone. */
  const typed = useRef(new Set<keyof PinDetails>());
  const needsPin = complaintNeedsPin({ latitude, longitude, geocodeStatus: latitude !== null && longitude !== null ? 'Mapped' : 'Needs Pin' });

  const handlePinPick = async (point: {
    latitude: number;
    longitude: number;
    address?: string;
    street?: string;
    crossStreet?: string;
    zipCode?: string;
  }) => {
    setLatitude(point.latitude);
    setLongitude(point.longitude);
    if (point.address && !address.trim()) setAddress(point.address);
    if (point.zipCode) setZipCode(point.zipCode);
    const kept = detailsForNewPin({ crossStreet, blockLot, censusTract }, complaint, !complaintNeedsPin(complaint), typed.current);
    setCrossStreet(kept.crossStreet);
    setBlockLot(kept.blockLot);
    setCensusTract(kept.censusTract);

    const seq = ++lookupSeq.current;
    setLookingUp(true);
    setLookupMessage('Looking up cross street, block/lot and census tract…');
    // A lookup that never answers mustn't hold up saving.
    const answered = <T,>(lookup: Promise<T>) => Promise.race([lookup.catch(() => null), new Promise<null>(resolve => { setTimeout(() => resolve(null), LOOKUP_WAIT_MS); })]);
    const [cross, details] = await Promise.all([
      answered(lookupCrossStreet({ data: { latitude: point.latitude, longitude: point.longitude, street: point.street } })),
      answered(lookupLocationDetails({ data: { latitude: point.latitude, longitude: point.longitude } })),
    ]);
    if (seq !== lookupSeq.current) return;
    const found = { crossStreet: cross?.crossStreet ?? '', blockLot: details?.blockLot ?? '', censusTract: details?.censusTract ?? '' };
    // Only blanks are filled, so what the complaint said, or what was typed meanwhile, stays.
    const fill = (value: string) => (current: string) => (current.trim() ? current : value);
    setCrossStreet(fill(found.crossStreet));
    setBlockLot(fill(found.blockLot));
    setCensusTract(fill(found.censusTract));
    setLookingUp(false);
    setLookupMessage(Object.values(found).every(Boolean)
      ? 'Check the cross street, block/lot and census tract before saving.'
      : 'Some location details weren’t found. Check the cross street, block/lot and census tract before saving.');
  };

  useEffect(() => {
    if (error?.field) document.getElementById(error.field)?.focus();
  }, [error]);

  /** The message under the field that needs an answer. Focus reads it out. */
  const fieldProblem = (field: FieldId) => (error?.field === field ? error.message : undefined);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (lookingUp) return;
    const problem = editProblem({ address, locationType, complaintDetails });
    setError(problem);
    // editProblem has already asked for a location type; this tells TypeScript.
    if (problem || !locationType) return;

    setSaving(true);
    try {
      await editComplaintDetails({
        data: {
          id: complaint.id,
          address: address.trim(),
          crossStreet: crossStreet.trim(),
          unitNumber: unitNumber.trim(),
          zipCode: zipCode.trim(),
          blockLot: blockLot.trim(),
          censusTract: censusTract.trim(),
          latitude,
          longitude,
          caseNumber: caseNumber.trim(),
          locationId: locationId.trim(),
          dateReceived: dateReceived.trim(),
          locationType,
          complaintType: (complaintType || '') as '' | (typeof COMPLAINT_TYPES)[number],
          methodReceived: (methodReceived || '') as '' | (typeof METHODS_RECEIVED)[number],
          facilityName: facilityName.trim(),
          facilityWebsite: facilityWebsite.trim(),
          facilityOwnership: facilityOwnership.trim(),
          facilityContactName: facilityContactName.trim(),
          facilityContactPhone: facilityContactPhone.trim(),
          facilityContactEmail: facilityContactEmail.trim(),
          complaintDetails: complaintDetails.trim(),
        },
      });
      toast.success(latitude !== null && longitude !== null ? 'Complaint and map pin saved.' : 'Complaint changes saved.');
      saved();
      await onSaved();
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : 'Could not save complaint changes.' });
    } finally {
      setSaving(false);
    }
  };

  const selectClass = 'h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm';

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <div>
        <Button variant="ghost" className="-ml-3 min-h-11" onClick={cancel}>
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          Back to complaint {complaint.complaintId}
        </Button>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Edit complaint {complaint.complaintId}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Update location details, place or adjust the San Francisco map pin, or edit facility information. Complainant identity details are not stored here.
        </p>
      </div>

      {needsPin && (
        <div role="status" className="flex items-start gap-2.5 rounded-xl border border-warning/50 bg-warning/15 p-4 text-sm text-foreground">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" aria-hidden="true" />
          <p>
            <strong>Needs Pin:</strong> Search or click the map below to place a pin for this complaint. Saving coordinates marks it as <strong>Mapped</strong> on the SF Activity Map.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card asChild className="space-y-4 p-4 sm:p-6">
        <section>
          <h2 className="text-base font-semibold">Location &amp; map pin</h2>
          <LocationPicker
            value={{ latitude: latitude ?? undefined, longitude: longitude ?? undefined }}
            onChange={point => void handlePinPick(point)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="font-mono">
              {latitude !== null && longitude !== null
                ? `Saved pin: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
                : 'No map pin saved yet (Needs Pin)'}
            </span>
            {latitude !== null && longitude !== null && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 text-xs"
                onClick={() => {
                  lookupSeq.current += 1;
                  setLookingUp(false);
                  setLookupMessage('');
                  setLatitude(null);
                  setLongitude(null);
                }}
              >
                Clear pin
              </Button>
            )}
          </div>
          <p role="status" className={lookupMessage ? 'text-sm text-muted-foreground' : 'sr-only'}>{lookupMessage}</p>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Street address or intersection" htmlFor="edit-address" hint={fieldProblem('edit-address')} className="sm:col-span-2 [&_p]:font-medium [&_p]:text-destructive">
              <Input id="edit-address" aria-invalid={fieldProblem('edit-address') ? true : undefined} className="h-11" value={address} onChange={e => setAddress(e.target.value)} />
            </TextField>
            <TextField label="Cross street" htmlFor="edit-cross-street">
              <Input id="edit-cross-street" className="h-11" value={crossStreet} onChange={e => { typed.current.add('crossStreet'); setCrossStreet(e.target.value); }} />
            </TextField>
            <TextField label="Unit #" htmlFor="edit-unit">
              <Input id="edit-unit" className="h-11" value={unitNumber} onChange={e => setUnitNumber(e.target.value)} />
            </TextField>
            <TextField label="ZIP code" htmlFor="edit-zip">
              <Input id="edit-zip" className="h-11" value={zipCode} onChange={e => setZipCode(e.target.value)} />
            </TextField>
            <TextField label="Block / Lot" htmlFor="edit-block-lot">
              <Input id="edit-block-lot" className="h-11" value={blockLot} onChange={e => { typed.current.add('blockLot'); setBlockLot(e.target.value); }} />
            </TextField>
            <TextField label="Location type" htmlFor="edit-location-type" hint={fieldProblem('edit-location-type')} className="[&_p]:font-medium [&_p]:text-destructive">
              <select
                id="edit-location-type"
                aria-invalid={fieldProblem('edit-location-type') ? true : undefined}
                value={locationType}
                onChange={e => setLocationType(e.target.value as (typeof LOCATION_TYPES)[number])}
                className={selectClass}
              >
                <option value="">Select location type</option>
                {LOCATION_TYPES.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </TextField>
            <TextField label="Census tract" htmlFor="edit-census">
              <Input id="edit-census" className="h-11" value={censusTract} onChange={e => { typed.current.add('censusTract'); setCensusTract(e.target.value); }} />
            </TextField>
          </div>
        </section>
        </Card>

        <Card asChild className="space-y-4 p-4 sm:p-6">
        <section>
          <h2 className="text-base font-semibold">Complaint record</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Complaint ID (read-only)" htmlFor="edit-complaint-id">
              <Input id="edit-complaint-id" className="h-11 bg-muted font-mono" value={complaint.complaintId} readOnly disabled />
            </TextField>
            <TextField label="311 Case #" htmlFor="edit-311">
              <Input id="edit-311" className="h-11" value={caseNumber} onChange={e => setCaseNumber(e.target.value)} />
            </TextField>
            <TextField label="Location ID" htmlFor="edit-location-id">
              <Input id="edit-location-id" className="h-11" value={locationId} onChange={e => setLocationId(e.target.value)} />
            </TextField>
            <TextField label="Date received" htmlFor="edit-date-received">
              <DatePicker id="edit-date-received" className="h-11" value={toDate(dateReceived)} onChange={d => setDateReceived(dateValue(d))} onUncommitted={setDateHalfTyped} />
            </TextField>
            <TextField label="Complaint type" htmlFor="edit-complaint-type">
              <select
                id="edit-complaint-type"
                value={complaintType}
                onChange={e => setComplaintType(e.target.value)}
                className={selectClass}
              >
                <option value="">Not specified</option>
                {COMPLAINT_TYPES.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </TextField>
            <TextField label="Method received" htmlFor="edit-method">
              <select
                id="edit-method"
                value={methodReceived}
                onChange={e => setMethodReceived(e.target.value)}
                className={selectClass}
              >
                <option value="">Not specified</option>
                {METHODS_RECEIVED.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </TextField>
          </div>
          <TextField label="Complaint narrative" htmlFor="edit-details" hint={fieldProblem('edit-details')} className="[&_p]:font-medium [&_p]:text-destructive">
            <Textarea
              id="edit-details"
              aria-invalid={fieldProblem('edit-details') ? true : undefined}
              rows={5}
              value={complaintDetails}
              onChange={e => setComplaintDetails(e.target.value)}
              placeholder="Complaint details without complainant names or contact info."
            />
          </TextField>
        </section>
        </Card>

        <Card asChild className="space-y-4 p-4 sm:p-6">
        <section>
          <h2 className="text-base font-semibold">Facility &amp; owner contact (optional)</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Facility / business name" htmlFor="edit-facility-name">
              <Input id="edit-facility-name" className="h-11" value={facilityName} onChange={e => setFacilityName(e.target.value)} />
            </TextField>
            <TextField label="Facility website" htmlFor="edit-facility-website">
              <Input id="edit-facility-website" type="url" className="h-11" value={facilityWebsite} onChange={e => setFacilityWebsite(e.target.value)} placeholder="https://example.com" />
            </TextField>
            <TextField label="Permit owner / ownership" htmlFor="edit-ownership">
              <Input id="edit-ownership" className="h-11" value={facilityOwnership} onChange={e => setFacilityOwnership(e.target.value)} />
            </TextField>
            <TextField label="Facility contact name" htmlFor="edit-contact-name">
              <Input id="edit-contact-name" className="h-11" value={facilityContactName} onChange={e => setFacilityContactName(e.target.value)} />
            </TextField>
            <TextField label="Facility contact phone" htmlFor="edit-contact-phone">
              <Input id="edit-contact-phone" type="tel" className="h-11" value={facilityContactPhone} onChange={e => setFacilityContactPhone(e.target.value)} />
            </TextField>
            <TextField label="Facility contact email" htmlFor="edit-contact-email">
              <Input id="edit-contact-email" type="email" className="h-11" value={facilityContactEmail} onChange={e => setFacilityContactEmail(e.target.value)} />
            </TextField>
          </div>
        </section>
        </Card>

        <div ref={bar} className="sticky bottom-[var(--bottom-nav-h,0px)] z-10 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-surface px-4 pb-[calc(0.75rem+max(0px,env(safe-area-inset-bottom)-var(--bottom-nav-h,0px)))] pt-3 sm:static sm:m-0 sm:border-0 sm:bg-transparent sm:p-0">
          {/* A field problem is read out when focus moves to the field, so only other failures are announced here. */}
          {error && (
            <p role={error.field ? undefined : 'alert'} className="w-full rounded-lg border border-destructive/40 bg-destructive-soft px-4 py-3 text-sm text-destructive">
              {error.message}
            </p>
          )}
          <Button type="button" variant="outline" className="min-h-11 flex-1 sm:flex-none" onClick={cancel} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" className="min-h-11 flex-1 px-6 sm:flex-none" disabled={saving || lookingUp}>
            {saving || lookingUp ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="mr-2 h-4 w-4" aria-hidden="true" />}
            {lookingUp ? 'Looking up location…' : 'Save changes'}
          </Button>
        </div>
      </form>
      {dialog}
    </div>
  );
}
