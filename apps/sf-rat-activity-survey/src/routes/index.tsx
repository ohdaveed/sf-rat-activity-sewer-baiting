import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Button } from '@project/components/ui/button';
import { Badge } from '@project/components/ui/badge';
import { Input } from '@project/components/ui/input';
import { DatePicker } from '@project/components/ui/date-picker';
import { Skeleton } from '@project/components/ui/skeleton';
import { toast } from 'sonner';
import { ClipboardList, FilePlus2, MapPin, MapPinned, Settings, Shield, SlidersHorizontal, Waves } from 'lucide-react';
import { ComplaintIntake } from '../components/ComplaintIntake';
import { ComplaintDetail } from '../components/ComplaintDetail';
import { InspectionForm } from '../components/InspectionForm';
import { SettingsPanel } from '../components/SettingsPanel';
import { BaitingRequests } from '../components/BaitingRequests';
import { BaitingRequestForm, type PendingBaiting } from '../components/BaitingRequestForm';
import { MapView } from '../components/MapView';
import { createBaitingRequest, importComplaints, listComplaints, listTechnicians, getAppBootstrap } from '../lib/reports.functions';
import type { ComplaintSummary, TeamMember } from '../lib/reports.types';

const bootstrapQuery = queryOptions({ queryKey: ['app', 'bootstrap'], queryFn: () => getAppBootstrap() });
const complaintsQuery = queryOptions({ queryKey: ['complaints', 'list'], queryFn: () => listComplaints() });
const staffQuery = queryOptions({ queryKey: ['staff', 'team'], queryFn: () => listTechnicians() });
const localDate = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const dateString = (value?: Date) => value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : '';
const PENDING_KEY = 'sf-rat-pending-baiting-v1';
const readPending = (): PendingBaiting[] => { try { const value: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]'); return Array.isArray(value) ? value as PendingBaiting[] : []; } catch { return []; } };
const writePending = (items: PendingBaiting[]) => { try { localStorage.setItem(PENDING_KEY, JSON.stringify(items)); } catch { toast.error('Could not store the offline request on this device.'); } };

export const Route = createFileRoute('/')({
  ssr: 'data-only',
  head: () => ({ meta: [{ title: 'SF Rat Activity Survey' }, { name: 'description', content: 'San Francisco Environmental Health complaint and field activity management' }] }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(bootstrapQuery), context.queryClient.ensureQueryData(complaintsQuery), context.queryClient.ensureQueryData(staffQuery)]),
  pendingComponent: LoadingPage,
  component: App,
});
function LoadingPage() { return <div className="grid min-h-screen md:grid-cols-[240px_1fr]"><Skeleton className="hidden h-screen rounded-none md:block" /><div className="space-y-6 p-6"><Skeleton className="h-10 w-72" /><Skeleton className="h-24 w-full" /><Skeleton className="h-80 w-full" /></div></div>; }

type Page = 'complaints' | 'new' | 'detail' | 'inspection' | 'map' | 'baiting' | 'requestNew' | 'settings';
type SortKey = 'complaintId' | 'caseNumber' | 'address' | 'dateReceived' | 'status' | 'assignedInspector';
function App() {
  const queryClient = useQueryClient();
  const { data: bootstrap } = useSuspenseQuery(bootstrapQuery);
  const { data: result } = useSuspenseQuery(complaintsQuery);
  const { data: staff } = useSuspenseQuery(staffQuery);
  const [complaints, setComplaints] = useState<ComplaintSummary[]>(result.records);
  const [page, setPage] = useState<Page>('complaints');
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('Open');
  const [mine, setMine] = useState(true);
  const [inspector, setInspector] = useState('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('dateReceived');
  const [descending, setDescending] = useState(true);
  const [pageNumber, setPageNumber] = useState(0);
  const [importing, setImporting] = useState(false);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState<PendingBaiting[]>([]);
  const [pendingOpen, setPendingOpen] = useState(false);
  const syncing = useRef(false);
  useEffect(() => { setComplaints(result.records); }, [result.records]);
  useEffect(() => { setOnline(navigator.onLine); setPending(readPending()); const onChange = () => setOnline(navigator.onLine); window.addEventListener('online', onChange); window.addEventListener('offline', onChange); return () => { window.removeEventListener('online', onChange); window.removeEventListener('offline', onChange); }; }, []);
  const staffNames = useMemo(() => new Map((staff ?? []).map((person: TeamMember) => [person.id, person.name || person.email])), [staff]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return complaints.filter(item => {
      const matchesStatus = status === 'Archived' ? item.archived : !item.archived && (status === 'All statuses' || item.status === status);
      const matchesMine = !mine || item.assignedInspector.includes(bootstrap.user.id);
      const matchesInspector = inspector === 'All' || item.assignedInspector.includes(inspector);
      const received = item.dateReceived;
      const matchesDate = (!fromDate || received >= fromDate) && (!toDate || received <= toDate);
      const matchesSearch = !term || `${item.complaintId} ${item.caseNumber} ${item.address}`.toLowerCase().includes(term);
      return matchesStatus && matchesMine && matchesInspector && matchesDate && matchesSearch;
    }).sort((a, b) => {
      const left = sortKey === 'assignedInspector' ? (staffNames.get(a.assignedInspector[0] ?? '') ?? '') : a[sortKey];
      const right = sortKey === 'assignedInspector' ? (staffNames.get(b.assignedInspector[0] ?? '') ?? '') : b[sortKey];
      const comparison = String(left ?? '').localeCompare(String(right ?? ''), undefined, { numeric: true });
      return descending ? -comparison : comparison;
    });
  }, [complaints, search, status, mine, inspector, fromDate, toDate, sortKey, descending, bootstrap.user.id, staffNames]);
  const pageRows = visible.slice(pageNumber * 25, pageNumber * 25 + 25);
  const selected = complaints.find(item => item.id === selectedId);
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ['complaints'] }); await queryClient.invalidateQueries({ queryKey: ['baiting'] }); };
  const queueRequest = (request: PendingBaiting) => { const next = [...readPending(), request]; writePending(next); setPending(next); };
  const syncPending = useCallback(async () => {
    if (!navigator.onLine || syncing.current) return;
    const queued = readPending();
    if (!queued.length) { setPending([]); return; }
    syncing.current = true;
    let remaining = [...queued];
    try {
      for (const request of queued) {
        try {
          const result = await createBaitingRequest({ data: request });
          remaining = remaining.filter(item => item.submissionKey !== request.submissionKey);
          writePending(remaining); setPending(remaining);
          toast[result.sent ? 'success' : 'warning'](result.sent ? 'Pending request synced and sent to Pestec.' : result.reason === 'no_recipient' ? 'Pending request synced; add a Pestec recipient before sending.' : 'Pending request synced, but delivery needs a retry.');
          await queryClient.invalidateQueries({ queryKey: ['baiting'] });
        } catch (error) { toast.error(error instanceof Error ? `Sync paused: ${error.message}` : 'Sync paused. Your request is still waiting.'); break; }
      }
    } finally { syncing.current = false; }
  }, [queryClient]);
  useEffect(() => { if (online) void syncPending(); }, [online, syncPending]);
  const openPage = (next: Page) => { setPage(next); setSelectedId(''); };
  const onCreated = async (complaint: ComplaintSummary) => { await refresh(); setComplaints(current => [complaint, ...current.filter(item => item.id !== complaint.id)]); setSelectedId(complaint.id); setPage('detail'); };
  const exportView = () => {
    const rows = [['Complaint ID', '311 Case #', 'Address', 'Inspector', 'Date Received', 'Status'], ...visible.map(item => [item.complaintId, item.caseNumber, item.address, item.assignedInspector.map(id => staffNames.get(id) || '').join('; '), item.dateReceived, item.status])];
    const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'complaints-filtered.csv'; link.click(); URL.revokeObjectURL(url);
  };
  const handleImport = async (file?: File) => {
    if (!file) return;
    setImporting(true);
    try {
      const records = parseComplaintCsv(await file.text());
      let created = 0; let skipped = 0;
      for (let index = 0; index < records.length; index += 100) {
        const result = await importComplaints({ data: { records: records.slice(index, index + 100) } });
        created += result.created; skipped += result.skipped;
      }
      await refresh();
      toast.success(`Imported ${created} complaints${skipped ? `; skipped ${skipped} duplicate or incomplete rows` : ''}.`);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not import this CSV.'); }
    finally { setImporting(false); }
  };
  const sortBy = (key: SortKey) => { if (sortKey === key) setDescending(value => !value); else { setSortKey(key); setDescending(false); } setPageNumber(0); };

  return <div className="min-h-screen bg-background md:grid md:grid-cols-[240px_minmax(0,1fr)]">
    <aside className="hidden border-r bg-card md:sticky md:top-0 md:flex md:h-screen md:flex-col">
      <div className="flex items-center gap-3 border-b px-5 py-5"><span className="grid h-10 w-10 place-items-center rounded-md bg-primary text-primary-foreground"><Shield className="h-5 w-5" /></span><div className="min-w-0"><p className="truncate text-sm font-bold">SF Rat Activity Survey</p><p className="text-xs text-muted-foreground">Healthy Housing &amp; Vector Control</p></div></div>
      <nav className="space-y-1 p-3" aria-label="Main navigation"><NavItem active={page === 'new'} onClick={() => setPage('new')} icon={<FilePlus2 className="h-4 w-4" />}>New complaint</NavItem><NavItem active={page === 'complaints' || page === 'detail' || page === 'inspection'} onClick={() => openPage('complaints')} icon={<ClipboardList className="h-4 w-4" />}>Complaints</NavItem><NavItem active={page === 'requestNew'} onClick={() => setPage('requestNew')} icon={<FilePlus2 className="h-4 w-4" />}>New baiting request</NavItem><NavItem active={page === 'baiting'} onClick={() => openPage('baiting')} icon={<Waves className="h-4 w-4" />}>Baiting requests</NavItem><NavItem active={page === 'map'} onClick={() => openPage('map')} icon={<MapPinned className="h-4 w-4" />}>Map</NavItem><NavItem active={page === 'settings'} onClick={() => openPage('settings')} icon={<Settings className="h-4 w-4" />}>Settings</NavItem></nav>
      <div className="mt-auto border-t p-4 text-xs text-muted-foreground"><div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${online ? 'bg-green-600' : 'bg-destructive'}`} />{online ? 'Connected' : 'Offline — unsaved entries will not sync'}</div><p className="mt-2 truncate">{bootstrap.user.name || bootstrap.user.email}</p></div>
    </aside>
    <main className="min-w-0 px-4 pb-24 pt-5 sm:px-7 sm:pt-7 lg:px-10">
      {pending.length > 0 && <div className="mx-auto mb-5 max-w-[1440px]"><Button variant="outline" onClick={() => setPendingOpen(true)}><span className="mr-2 h-2 w-2 rounded-full bg-amber-500" />Pending Sync · {pending.length}</Button></div>}
      {pendingOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"><section role="dialog" aria-modal="true" aria-labelledby="pending-heading" className="max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-xl bg-card p-5 shadow-xl"><div className="flex items-start justify-between gap-4"><div><h2 id="pending-heading" className="text-lg font-semibold">Pending Sync</h2><p className="mt-1 text-sm text-muted-foreground">These requests are stored on this device and will sync when online.</p></div><Button variant="ghost" onClick={() => setPendingOpen(false)}>Close</Button></div><div className="mt-4 divide-y">{pending.map(item => <div key={item.submissionKey} className="py-3"><p className="font-medium">{item.location || 'Location pending'}</p><p className="mt-1 text-xs text-muted-foreground">Observed {item.dateObserved} · {item.observedRodentActivity.join(', ')}</p></div>)}</div><div className="mt-4 flex justify-end"><Button disabled={!online || syncing.current} onClick={() => void syncPending()}>{online ? 'Sync now' : 'Waiting for connection'}</Button></div></section></div>}
      {page === 'complaints' && <section className="mx-auto max-w-[1440px] space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">San Francisco · Environmental Health</p><h1 className="mt-1 text-3xl font-bold">Complaints</h1><p className="mt-2 text-sm text-muted-foreground">Intake, assignment, and field follow-up for rodent activity.</p></div><Button onClick={() => openPage('new')}><FilePlus2 className="mr-2 h-4 w-4" />New complaint</Button></header>
        <section className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4"><div className="flex gap-1 rounded-md bg-muted p-1"><Toggle active={mine} onClick={() => { setMine(true); setPageNumber(0); }}>Mine</Toggle><Toggle active={!mine} onClick={() => { setMine(false); setPageNumber(0); }}>All</Toggle></div><label className="relative"><Input value={search} onChange={event => { setSearch(event.target.value); setPageNumber(0); }} placeholder="Complaint ID, 311 case, address" aria-label="Search complaints" /></label><select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={status} onChange={event => { setStatus(event.target.value); setPageNumber(0); }}><option>Open</option><option>Inspected</option><option>No Activity</option><option>Request Sent</option><option>Closed</option><option>All statuses</option>{bootstrap.isSupervisor && <option>Archived</option>}</select><select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={inspector} onChange={event => setInspector(event.target.value)}><option value="All">All inspectors</option>{staff.map((person: TeamMember) => <option key={person.id} value={person.id}>{person.name || person.email}</option>)}</select><label className="space-y-1 text-xs text-muted-foreground">Received from<DatePicker value={localDate(fromDate)} onChange={date => setFromDate(dateString(date))} /></label><label className="space-y-1 text-xs text-muted-foreground">Received through<DatePicker value={localDate(toDate)} onChange={date => setToDate(dateString(date))} /></label><div className="flex flex-wrap gap-2 xl:col-span-2"><Button variant="outline" onClick={exportView}>Export filtered CSV</Button><label className="inline-flex h-10 cursor-pointer items-center rounded-md border px-4 text-sm font-medium hover:bg-muted">{importing ? 'Importing…' : 'Import CSV'}<input type="file" accept=".csv,text/csv" className="sr-only" disabled={importing} onChange={event => { void handleImport(event.target.files?.[0]); event.currentTarget.value = ''; }} /></label><span className="self-center text-xs text-muted-foreground">Only complaint fields are imported or exported; personal contact columns are ignored.</span></div></section>
        <section className="overflow-hidden rounded-xl border bg-card"><div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4"><div><h2 className="font-semibold">{status === 'Archived' ? 'Archived complaints' : mine ? 'My queue' : 'All complaints'}</h2><p className="mt-1 text-xs text-muted-foreground">{visible.length} matching · 25 per page</p></div><Badge variant="secondary">{status}</Badge></div><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-muted/40 text-xs text-muted-foreground"><tr><SortHead label="Complaint ID" onClick={() => sortBy('complaintId')} /><SortHead label="311 Case #" onClick={() => sortBy('caseNumber')} /><SortHead label="Address" onClick={() => sortBy('address')} /><SortHead label="Inspector" onClick={() => sortBy('assignedInspector')} /><SortHead label="Received" onClick={() => sortBy('dateReceived')} /><SortHead label="Status" onClick={() => sortBy('status')} /></tr></thead><tbody className="divide-y">{pageRows.map(item => <tr key={item.id} className="cursor-pointer hover:bg-muted/30" onClick={() => { setSelectedId(item.id); setPage('detail'); }}><td className="px-4 py-3 font-mono text-xs font-semibold text-primary">{item.complaintId}</td><td className="px-4 py-3">{item.caseNumber || '—'}</td><td className="max-w-xs truncate px-4 py-3">{item.address || 'Location pending'}</td><td className="px-4 py-3">{item.assignedInspector.map(id => staffNames.get(id)).filter(Boolean).join(', ') || 'Unassigned'}</td><td className="whitespace-nowrap px-4 py-3">{item.dateReceived || '—'}</td><td className="px-4 py-3"><Badge variant={item.status === 'Closed' ? 'secondary' : 'default'}>{item.archived ? 'Archived' : item.status}</Badge></td></tr>)}</tbody></table>{pageRows.length === 0 && <p className="px-5 py-12 text-center text-sm text-muted-foreground">No matching complaints. Change your filters or add a complaint.</p>}</div><div className="flex items-center justify-between border-t px-5 py-3"><span className="text-xs text-muted-foreground">Page {pageNumber + 1} of {Math.max(1, Math.ceil(visible.length / 25))}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={pageNumber === 0} onClick={() => setPageNumber(value => value - 1)}>Previous</Button><Button variant="outline" size="sm" disabled={(pageNumber + 1) * 25 >= visible.length} onClick={() => setPageNumber(value => value + 1)}>Next</Button></div></div></section>
        <p className="text-xs text-muted-foreground">The queue is limited to the latest 2,000 complaints. Names, phone numbers, and complainant addresses are never included in exports.</p>
      </section>}
      {page === 'new' && <ComplaintIntake onBack={() => openPage('complaints')} onCreated={onCreated} />}
      {page === 'detail' && selectedId && <ComplaintDetail id={selectedId} userId={bootstrap.user.id} isSupervisor={bootstrap.isSupervisor} onBack={() => openPage('complaints')} onInspect={() => setPage('inspection')} onArchived={() => { void refresh(); openPage('complaints'); }} />}
      {page === 'inspection' && selected && <InspectionForm complaint={selected} onCancel={() => setPage('detail')} onCreated={async () => { await refresh(); setPage('detail'); }} />}
      {page === 'map' && <MapView />}
      {page === 'baiting' && <BaitingRequests userId={bootstrap.user.id} isSupervisor={bootstrap.isSupervisor} onNew={() => setPage('requestNew')} />}
      {page === 'requestNew' && <BaitingRequestForm onBack={() => setPage('baiting')} onQueue={queueRequest} onSubmitted={async () => { await refresh(); setPage('baiting'); }} />}
      {page === 'settings' && <SettingsPanel isSupervisor={bootstrap.isSupervisor} workPhone={bootstrap.workPhone} />}
      {result.hasMore && page === 'complaints' && <p className="sr-only">More complaints are available beyond the current loaded set.</p>}
    </main>
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-card/95 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden" aria-label="Mobile navigation"><MobileNav active={['complaints','new','detail','inspection'].includes(page)} onClick={() => openPage('complaints')} icon={<ClipboardList className="h-4 w-4" />}>Complaints</MobileNav><MobileNav active={page === 'map'} onClick={() => openPage('map')} icon={<MapPin className="h-4 w-4" />}>Map</MobileNav><MobileNav active={page === 'baiting'} onClick={() => openPage('baiting')} icon={<Waves className="h-4 w-4" />}>Baiting</MobileNav><MobileNav active={page === 'requestNew'} onClick={() => setPage('requestNew')} icon={<FilePlus2 className="h-4 w-4" />}>+ Request</MobileNav></nav>
  </div>;
}

function NavItem({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) { return <button onClick={onClick} className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium ${active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>{icon}<span>{children}</span></button>; }
function MobileNav({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) { return <button onClick={onClick} className={`flex min-w-0 flex-col items-center gap-1 rounded-md px-1 py-1.5 text-[11px] ${active ? 'font-semibold text-primary' : 'text-muted-foreground'}`}>{icon}<span className="truncate">{children}</span></button>; }
function Toggle({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) { return <button type="button" onClick={onClick} className={`flex-1 rounded px-3 py-2 text-sm ${active ? 'bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground'}`}>{children}</button>; }
function SortHead({ label, onClick }: { label: string; onClick: () => void }) { return <th className="px-4 py-3"><button className="font-semibold" onClick={onClick}>{label}</button></th>; }

function parseComplaintCsv(text: string) {
  const lines = text.replaceAll(String.fromCharCode(13), '').replace(String.fromCharCode(65279), '').split(String.fromCharCode(10)).filter(line => line.trim());
  if (lines.length < 2) throw new Error('The CSV needs a header row and at least one complaint row.');
  const parseRow = (line: string) => { const cells: string[] = []; let cell = ''; let quoted = false; for (let i = 0; i < line.length; i++) { const char = line[i]; if (char === '"' && line[i + 1] === '"' && quoted) { cell += '"'; i++; } else if (char === '"') quoted = !quoted; else if (char === ',' && !quoted) { cells.push(cell.trim()); cell = ''; } else cell += char; } cells.push(cell.trim()); return cells; };
  const headers = parseRow(lines[0]).map(value => value.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const pick = (row: string[], ...keys: string[]) => { const index = headers.findIndex(header => keys.includes(header)); return index < 0 ? '' : row[index] ?? ''; };
  return lines.slice(1).map(line => { const row = parseRow(line); return {
    complaintId: pick(row, 'complaintid', 'id'), caseNumber: pick(row, '311casenumber', '311caseno', 'casenumber'),
    dateReceived: pick(row, 'datereceived', 'received'), locationType: pick(row, 'locationtype') || 'Other',
    complaintType: pick(row, 'complainttype') || 'Animals and Pests / Rats', methodReceived: pick(row, 'methodreceived'),
    address: pick(row, 'address', 'streetaddress', 'location'), locationId: pick(row, 'locationid'),
    crossStreet: pick(row, 'crossstreet', 'intersection'), unitNumber: pick(row, 'unitnumber', 'unit'), blockLot: pick(row, 'blocklot'),
    zipCode: pick(row, 'zipcode', 'zip'), complaintDetails: pick(row, 'complaintdetails', 'details'),
  }; }).filter(row => row.address);
}
