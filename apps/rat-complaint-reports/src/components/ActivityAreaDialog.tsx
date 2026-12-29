import { useEffect, useRef, useState } from 'react';
import { Crosshair, Loader2, Upload, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@project/components/ui/dialog';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { useUpload } from 'zitejs/upload';
import { toast } from 'sonner';
import { lookupCrossStreet } from '../lib/location.functions';
import { saveActivityArea } from '../lib/case-file.functions';
import { afterSignChange, missingEditedSigns } from '../lib/activity-groups';
import { MOSQUITO_LARVAE_CATCH_BASIN_TAG } from '../lib/baiting-logic';
import {
  ACTIVITY_SIGNS,
  ACTIVITY_LOCATION_TYPES,
  activityLocationType,
  type ActivityLocationType,
  type ActivitySign,
} from '../lib/case-file-logic';
import { highestSignLevel, signsMissingLevel, type SignLevelMap } from '../lib/sign-levels';
import type { ActivityView, AttachmentRef, ComplaintSummary } from '../lib/reports.types';
import { LocationPicker } from './LocationPicker';
import { SignLevelList } from './SignLevelList';
import { Field, FieldError, fieldInputClass, fieldTextareaClass, focusProblem } from './field-controls';
import { filterChipClass } from '@project/components/lib/choice-styles';
import { PickedCheck } from '@project/components/ui/picked-check';

type LocationMode = 'complaint' | 'address' | 'intersection';

const MAX_PHOTOS = 10;

export function ActivityAreaDialog({
  open,
  onOpenChange,
  complaint,
  area,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  complaint: ComplaintSummary;
  area: ActivityView;
  onSaved: () => Promise<void> | void;
}) {
  const [mode, setMode] = useState<LocationMode>('complaint');
  const [location, setLocation] = useState('');
  const [crossStreet, setCrossStreet] = useState('');
  const [locationType, setLocationType] = useState<ActivityLocationType>('Residential');
  const [zipCode, setZipCode] = useState('');
  const [latitude, setLatitude] = useState<number | undefined>(undefined);
  const [longitude, setLongitude] = useState<number | undefined>(undefined);
  const [signsObserved, setSignsObserved] = useState<ActivitySign[]>([]);
  const [signLevels, setSignLevels] = useState<SignLevelMap>({});
  const [showMissing, setShowMissing] = useState(false);
  const [exactSpot, setExactSpot] = useState('');
  const [details, setDetails] = useState('');
  const [photos, setPhotos] = useState<AttachmentRef[]>([]);
  const [error, setError] = useState('');
  /** Which answer needs fixing, and why. The message goes under that question. */
  const [problem, setProblem] = useState<{ field: 'location' | 'pin' | 'signs'; message: string } | null>(null);
  const problemAt = (field: 'location' | 'pin' | 'signs') => (problem?.field === field ? problem.message : undefined);
  const clearProblem = (field: 'location' | 'pin' | 'signs') => setProblem(current => (current?.field === field ? null : current));
  useEffect(() => {
    if (problem?.field === 'location') document.getElementById('area-location')?.focus();
    else if (problem) focusProblem(document.getElementById(problem.field === 'pin' ? 'area-pin' : 'area-signs'));
  }, [problem]);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  const { upload, isUploading } = useUpload();
  const crossLookupSeq = useRef(0);

  useEffect(() => {
    if (!open) return;
    setError('');
    setShowMissing(false);
    if (area) {
      const matchesComplaint = area.location.trim().toLowerCase() === complaint.address.trim().toLowerCase();
      setMode(matchesComplaint ? 'complaint' : /[&/@]|\bat\b/i.test(area.location) ? 'intersection' : 'address');
      setLocation(area.location || complaint.address);
      setCrossStreet(area.crossStreet || '');
      setLocationType(activityLocationType(area.locationType) ?? 'Residential');
      setZipCode(area.zipCode || complaint.zipCode || '');
      setLatitude(area.latitude ?? complaint.latitude ?? undefined);
      setLongitude(area.longitude ?? complaint.longitude ?? undefined);
      setSignsObserved(
        area.signsObserved.filter((s): s is ActivitySign => (ACTIVITY_SIGNS as readonly string[]).includes(s)),
      );
      setSignLevels(area.signLevels);
      setExactSpot(area.exactSpot);
      setDetails(area.details || '');
      setPhotos(area.photos ?? []);
    } else {
      setMode('complaint');
      setLocation(complaint.address || '');
      setCrossStreet(complaint.crossStreet || '');
      setLocationType(activityLocationType(complaint.locationType) ?? 'Residential');
      setZipCode(complaint.zipCode || '');
      setLatitude(complaint.latitude ?? undefined);
      setLongitude(complaint.longitude ?? undefined);
      setSignsObserved([]);
      setSignLevels({});
      setDetails('');
      setPhotos([]);
    }
  }, [open, area, complaint]);

  const applyMode = (nextMode: LocationMode) => {
    setMode(nextMode);
    if (nextMode === 'complaint') {
      setLocation(complaint.address || '');
      setCrossStreet(complaint.crossStreet || '');
      setZipCode(complaint.zipCode || '');
      if (complaint.latitude !== null && complaint.longitude !== null) {
        setLatitude(complaint.latitude);
        setLongitude(complaint.longitude);
      }
    }
  };

  const locateMe = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      toast.error('This device cannot share GPS location. Drop a pin on the map.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setLatitude(lat);
        setLongitude(lng);
        clearProblem('pin');
        setLocating(false);
        const seq = ++crossLookupSeq.current;
        void lookupCrossStreet({ data: { latitude: lat, longitude: lng } })
          .then(res => {
            if (seq === crossLookupSeq.current && res.crossStreet && !crossStreet) {
              setCrossStreet(res.crossStreet);
            }
          })
          .catch(() => {});
      },
      err => {
        setLocating(false);
        toast.error(err.code === err.PERMISSION_DENIED ? 'Location permission denied.' : 'Could not read device GPS.');
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    const slots = Math.max(0, MAX_PHOTOS - photos.length);
    const chosen = Array.from(files).slice(0, slots);
    if (!chosen.length) {
      toast.info(`Maximum ${MAX_PHOTOS} photos for each activity.`);
      return;
    }
    try {
      const uploaded = await Promise.all(
        chosen.map(async file => ({ ...(await upload(file)), filename: file.name })),
      );
      setPhotos(prev => [...prev, ...uploaded.map(u => ({ url: u.url, filename: u.filename }))]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Photo upload failed.');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setProblem(null);

    if (!location.trim()) {
      setProblem({ field: 'location', message: 'Enter the location for this activity.' });
      return;
    }
    if (latitude === undefined || longitude === undefined) {
      setProblem({ field: 'pin', message: 'Drop a pin on the map or tap Use my location so GPS coordinates are saved.' });
      return;
    }
    const otherActivity = area.otherPestsOnly || area.pestDetails.length > 0 ? MOSQUITO_LARVAE_CATCH_BASIN_TAG : '';
    const after = afterSignChange({ pests: area.pests, signs: area.signsObserved, otherActivity, treatmentPoint: area.treatmentPoint }, signsObserved);
    if (missingEditedSigns({ noActivityObserved: area.noActivityObserved, groupKey: 'edit', pests: area.pests, signs: area.signsObserved, otherActivity }, { pests: after.pests, signs: signsObserved })) {
      setShowMissing(false);
      setProblem({ field: 'signs', message: 'Choose at least one sign.' });
      return;
    }
    const activityLevel = highestSignLevel(signsObserved, signLevels);
    const missing = signsMissingLevel(signsObserved, signLevels);
    if (missing.length) {
      setShowMissing(true);
      setProblem({ field: 'signs', message: `Choose Low, Moderate or High for: ${missing.join(', ')}.` });
      return;
    }

    setSaving(true);
    try {
      const { movedTo } = await saveActivityArea({
        data: {
          complaintId: complaint.id,
          areaId: area.id,
          seen: area.editCount,
          location: location.trim(),
          crossStreet: crossStreet.trim(),
          locationType,
          zipCode: zipCode.trim(),
          latitude,
          longitude,
          signsObserved,
          signLevels,
          activityLevel,
          exactSpot: exactSpot.trim(),
          details: details.trim(),
          photos: photos.map(p => ({ url: p.url, filename: p.filename || 'photo.jpg' })),
        },
      });
      if (!movedTo) toast.success('Activity updated.');
      else if (movedTo.stayed) toast.warning(`Activity updated, but it’s still under ${movedTo.address || 'its old location'}. You can move it on that location’s page.`);
      else if (movedTo.address) toast.success(`Activity updated and moved to ${movedTo.address}.`);
      else toast.warning('Activity updated. It no longer matches its old location, so a supervisor has to choose the new one.');
      await onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this activity.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent form className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit activity</DialogTitle>
          <DialogDescription>
            Record rodent activity linked to complaint {complaint.complaintId}. Activity stays internal unless copied into a Pestec baiting request.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-sm font-semibold">Location mode</span>
            <div className="flex flex-wrap gap-2">
              {([
                ['complaint', 'Complaint address'],
                ['address', 'Street address'],
                ['intersection', 'Intersection'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyMode(key)}
                  aria-pressed={mode === key}
                  className={filterChipClass(mode === key)}
                >
                  <PickedCheck on={mode === key} />{label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Location" htmlFor="area-location" error={problemAt('location')}>
              <Input
                id="area-location"
                className={fieldInputClass}
                value={location}
                onChange={e => { setLocation(e.target.value); clearProblem('location'); }}
                placeholder={mode === 'intersection' ? 'e.g. Market St & 2nd St' : 'Street address or spot'}
              />
            </Field>
            <Field label="Location type" htmlFor="area-location-type">
              <select
                id="area-location-type"
                value={locationType}
                onChange={e => setLocationType(e.target.value as ActivityLocationType)}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm"
              >
                {ACTIVITY_LOCATION_TYPES.map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Cross street (optional)" htmlFor="area-cross-street">
              <Input
                id="area-cross-street"
                className={fieldInputClass}
                value={crossStreet}
                onChange={e => setCrossStreet(e.target.value)}
                placeholder="Nearest cross street"
              />
            </Field>
            <Field label="ZIP code (optional)" htmlFor="area-zip">
              <Input
                id="area-zip"
                className={fieldInputClass}
                value={zipCode}
                onChange={e => setZipCode(e.target.value)}
                placeholder="94105"
              />
            </Field>
          </div>

          <div id="area-pin" role="group" aria-label="GPS pin" aria-describedby={problemAt('pin') ? 'area-pin-error' : undefined} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">GPS pin (required)</span>
              <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={locateMe} disabled={locating}>
                {locating ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Crosshair className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />}
                Use my location
              </Button>
            </div>
            <LocationPicker
              value={{ latitude, longitude }}
              onChange={point => {
                setLatitude(point.latitude);
                setLongitude(point.longitude);
                clearProblem('pin');
                if (point.address && mode !== 'complaint') setLocation(point.address);
                if (point.zipCode) setZipCode(point.zipCode);
                const seq = ++crossLookupSeq.current;
                void lookupCrossStreet({ data: { latitude: point.latitude, longitude: point.longitude, street: point.street } })
                  .then(res => {
                    if (seq === crossLookupSeq.current && res.crossStreet) setCrossStreet(res.crossStreet);
                  })
                  .catch(() => {});
              }}
            />
            {problemAt('pin') && <FieldError id="area-pin-error">{problemAt('pin')}</FieldError>}
            {latitude !== undefined && longitude !== undefined && (
              <p className="font-mono text-xs text-muted-foreground">
                Saved GPS: {latitude.toFixed(6)}, {longitude.toFixed(6)}
              </p>
            )}
          </div>

          <div id="area-signs" role="group" aria-label="Signs observed" aria-describedby={problemAt('signs') && !showMissing ? 'area-signs-error' : undefined} className="space-y-2">
            <span className="text-sm font-semibold">Signs observed (required)</span>
            <p className="text-xs text-muted-foreground">Tap a sign to add it, then choose its level. Add as many as you saw.</p>
            <SignLevelList
              options={ACTIVITY_SIGNS}
              signs={signsObserved}
              levels={signLevels}
              onChange={(signs, levels) => {
                setSignsObserved(signs);
                setSignLevels(levels);
                clearProblem('signs');
              }}
              showMissing={showMissing}
            />
            {/* A sign with no level says so itself. */}
            {problemAt('signs') && !showMissing && <FieldError id="area-signs-error">{problemAt('signs')}</FieldError>}
          </div>

          <Field label="Where exactly? (optional)" htmlFor="area-spot" hint="Pestec sees this. Example: NW corner, in front of the bus stop.">
            <Input id="area-spot" className={fieldInputClass} value={exactSpot} maxLength={320} onChange={e => setExactSpot(e.target.value)} />
          </Field>

          <Field label="Field details (optional)" htmlFor="area-details">
            <Textarea
              id="area-details"
              rows={3}
              className={fieldTextareaClass}
              value={details}
              onChange={e => setDetails(e.target.value)}
              placeholder="Describe burrows, droppings, harborage, or nearby food sources without complainant PII."
            />
          </Field>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-sm font-semibold">Photos ({photos.length}/{MAX_PHOTOS})</span>
                <p className="text-xs text-muted-foreground">
                  Avoid photos showing complainant names, unit numbers, or private info.
                </p>
              </div>
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-muted">
                {isUploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
                {isUploading ? 'Uploading...' : 'Add photos'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={isUploading || photos.length >= MAX_PHOTOS}
                  onChange={e => void handlePhotoUpload(e.target.files)}
                  className="sr-only"
                />
              </label>
            </div>
            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {photos.map((photo, idx) => (
                  <div key={`${photo.url}-${idx}`} className="relative overflow-hidden rounded-lg border bg-muted/40">
                    <img src={photo.url} alt={photo.filename || `Area photo ${idx + 1}`} className="h-20 w-full object-cover" />
                    <button
                      type="button"
                      aria-label={`Remove photo ${photo.filename || idx + 1}`}
                      onClick={() => setPhotos(prev => prev.filter((_, i) => i !== idx))}
                      className="absolute right-0 top-0 grid h-11 w-11 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span className="grid h-7 w-7 place-items-center rounded-full border bg-background shadow-sm"><X className="h-4 w-4" aria-hidden="true" /></span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-11" disabled={saving || isUploading}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
