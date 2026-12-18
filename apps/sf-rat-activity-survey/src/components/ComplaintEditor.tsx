import { useState } from 'react';
import { z } from 'zod';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Textarea } from '@project/components/ui/textarea';
import { DatePicker } from '@project/components/ui/date-picker';
import { LocationPicker } from './LocationPicker';
import type { ComplaintSummary } from '../lib/reports.types';
import { toast } from 'sonner';

export type CoreValues = {
  complaintId: string; caseNumber: string; dateReceived: string; locationType: string; address: string; crossStreet: string; locationId: string;
  unitNumber: string; blockLot: string; zipCode: string; latitude: number | null; longitude: number | null; complaintType: string; methodReceived: string;
  facilityName: string; facilityOwnership: string; facilityContactName: string; facilityContactPhone: string; facilityContactEmail: string; complaintDetails: string;
};
const schema = z.object({
  complaintId: z.string().trim().min(1, 'Enter the Complaint ID.').max(100), caseNumber: z.string(), dateReceived: z.string(),
  locationType: z.string().trim().min(1, 'Enter the location type.'), address: z.string().trim().min(1, 'Enter the street address or intersection.'),
  crossStreet: z.string(), locationId: z.string(), unitNumber: z.string(), blockLot: z.string(), zipCode: z.string(),
  latitude: z.number().nullable(), longitude: z.number().nullable(), complaintType: z.string().trim().min(1, 'Enter a complaint type.'),
  methodReceived: z.string(), facilityName: z.string(), facilityOwnership: z.string(), facilityContactName: z.string(),
  facilityContactPhone: z.string(), facilityContactEmail: z.string().email('Enter a valid email address.').or(z.literal('')), complaintDetails: z.string(),
});
const toDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const dateString = (value?: Date) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : '';
const initial = (record: ComplaintSummary): CoreValues => ({
  complaintId: record.complaintId, caseNumber: record.caseNumber, dateReceived: record.dateReceived, locationType: record.locationType,
  address: record.address, crossStreet: record.crossStreet, locationId: record.locationId, unitNumber: record.unitNumber, blockLot: record.blockLot,
  zipCode: record.zipCode, latitude: record.latitude, longitude: record.longitude, complaintType: record.complaintType,
  methodReceived: record.methodReceived, facilityName: record.facilityName, facilityOwnership: record.facilityOwnership,
  facilityContactName: record.facilityContactName, facilityContactPhone: record.facilityContactPhone,
  facilityContactEmail: record.facilityContactEmail, complaintDetails: record.complaintDetails,
});

export function ComplaintEditor({ complaint, onClose, onSave }: { complaint: ComplaintSummary; onClose: () => void; onSave: (values: CoreValues) => Promise<void> }) {
  const [form, setForm] = useState<CoreValues>(() => initial(complaint));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof CoreValues>(key: K, value: CoreValues[K]) => setForm(current => ({ ...current, [key]: value }));
  const field = (key: Exclude<keyof CoreValues, 'latitude' | 'longitude'>, label: string, type = 'text') => <div className="space-y-1.5" key={key}><Label htmlFor={`edit-${key}`}>{label}</Label><Input id={`edit-${key}`} type={type} value={form[key]} onChange={event => set(key, event.target.value as never)} />{errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>}</div>;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) { const next: Record<string, string> = {}; parsed.error.issues.forEach(issue => { if (issue.path[0]) next[String(issue.path[0])] = issue.message; }); setErrors(next); toast.error('Check the highlighted complaint details.'); return; }
    setSaving(true);
    try { await onSave(parsed.data); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the complaint.'); }
    finally { setSaving(false); }
  };
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-3"><section role="dialog" aria-modal="true" aria-labelledby="complaint-editor-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-card p-5 shadow-xl sm:p-7"><div className="mb-5"><p className="text-xs font-semibold uppercase tracking-wider text-primary">Complaint record</p><h2 id="complaint-editor-title" className="mt-1 text-xl font-bold">Edit complaint details</h2></div><form onSubmit={submit} className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-2">{field('complaintId', 'Complaint ID')}{field('caseNumber', '311 Case #')}<div className="space-y-1.5"><Label>Date received (optional)</Label><DatePicker value={toDate(form.dateReceived)} onChange={date => set('dateReceived', dateString(date))} /></div>{field('locationType', 'Location type')}{field('complaintType', 'Complaint type')}{field('methodReceived', 'Method received')}</div>
    <section className="space-y-4 rounded-lg border p-4"><h3 className="font-semibold">Location</h3><div className="grid gap-4 sm:grid-cols-2">{field('address', 'Street address / first cross street')}{field('crossStreet', 'Cross street / second cross street')}{field('locationId', 'Location ID')}{field('unitNumber', 'Unit #')}{field('blockLot', 'Block / Lot')}{field('zipCode', 'ZIP code')}</div><LocationPicker value={{ latitude: form.latitude, longitude: form.longitude }} onChange={point => setForm(current => ({ ...current, address: point.address || current.address, zipCode: point.zipCode || current.zipCode, latitude: point.latitude, longitude: point.longitude }))} /></section>
    <section className="space-y-4"><h3 className="font-semibold">Facility details</h3><div className="grid gap-4 sm:grid-cols-2">{field('facilityName', 'Facility name')}{field('facilityOwnership', 'Permit owner')}{field('facilityContactName', 'Facility contact')}{field('facilityContactPhone', 'Facility phone', 'tel')}{field('facilityContactEmail', 'Facility email', 'email')}</div><div className="space-y-1.5"><Label htmlFor="edit-complaintDetails">Complaint details</Label><Textarea id="edit-complaintDetails" rows={4} value={form.complaintDetails} onChange={event => set('complaintDetails', event.target.value)} /></div></section>
    <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save complaint'}</Button></div>
  </form></section></div>;
}
