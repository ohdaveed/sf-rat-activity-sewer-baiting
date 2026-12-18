import { useEffect, useRef, useState } from 'react';
import { Loader } from '@googlemaps/js-api-loader';
import { MapPin } from 'lucide-react';
import { getMapData } from '../lib/reports.functions';

type Point = { id: string; kind: 'Complaint' | 'Activity area' | 'Baiting request'; label: string; detail: string; latitude: number; longitude: number };
const colors: Record<Point['kind'], string> = { Complaint: '#043578', 'Activity area': '#347EEB', 'Baiting request': '#16794B' };

export function MapView() {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const markers = useRef<google.maps.Marker[]>([]);
  const [points, setPoints] = useState<Point[]>([]);
  const [visible, setVisible] = useState<Record<Point['kind'], boolean>>({ Complaint: true, 'Activity area': true, 'Baiting request': true });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [limited, setLimited] = useState(false);
  const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;

  useEffect(() => {
    let active = true;
    getMapData().then(result => { if (active) { setPoints(result.points); setLimited(result.limited); } }).catch(() => { if (active) setError('Could not load map locations.'); });
    if (!apiKey || !element.current) { setLoading(false); setError('Google Maps is not connected for this app.'); return () => { active = false; }; }
    new Loader({ apiKey, version: 'weekly' }).importLibrary('maps').then(({ Map }) => {
      if (!active || !element.current) return;
      map.current = new Map(element.current, { center: { lat: 37.7749, lng: -122.4194 }, zoom: 12, mapTypeControl: false, streetViewControl: false, fullscreenControl: true });
      setLoading(false);
    }).catch(error => { console.error('Google Maps failed to load.', error); if (active) { setLoading(false); setError('Could not load Google Maps.'); } });
    return () => { active = false; markers.current.forEach(marker => marker.setMap(null)); };
  }, [apiKey]);

  useEffect(() => {
    if (!map.current) return;
    markers.current.forEach(marker => marker.setMap(null));
    markers.current = points.filter(point => visible[point.kind]).map(point => {
      const marker = new google.maps.Marker({ map: map.current!, position: { lat: point.latitude, lng: point.longitude }, title: `${point.kind}: ${point.label}`, icon: { path: google.maps.SymbolPath.CIRCLE, fillColor: colors[point.kind], fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2, scale: 7 } });
      const content = document.createElement('div');
      const title = document.createElement('strong'); title.textContent = point.label;
      const detail = document.createElement('div'); detail.textContent = `${point.kind} · ${point.detail}`;
      content.append(title, detail);
      const info = new google.maps.InfoWindow({ content });
      marker.addListener('click', () => info.open({ map: map.current!, anchor: marker }));
      return marker;
    });
  }, [points, visible]);

  return <div className="space-y-4">
    <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">San Francisco · Citywide view</p><h1 className="mt-1 text-3xl font-bold">Field map</h1><p className="mt-2 text-sm text-muted-foreground">Complaints, technician activity areas, and sewer-baiting requests with saved map pins.</p></div>
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">{(Object.keys(visible) as Point['kind'][]).map(kind => <label key={kind} className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm"><input type="checkbox" checked={visible[kind]} onChange={event => setVisible(current => ({ ...current, [kind]: event.target.checked }))} /><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors[kind] }} />{kind}</label>)}<span className="ml-auto text-xs text-muted-foreground">{points.filter(point => visible[point.kind]).length} mapped</span></div>
    <div className="relative h-[min(68vh,680px)] min-h-[380px] overflow-hidden rounded-xl border bg-muted"><div ref={element} className="h-full w-full" />{loading && <div className="absolute inset-0 grid place-items-center bg-background/80 text-sm text-muted-foreground">Loading map…</div>}{error && <div className="absolute left-3 right-3 top-3 rounded-lg bg-background/95 p-3 text-sm text-destructive">{error}</div>}</div>
    {limited && <p className="text-xs text-muted-foreground">The map is showing the latest locations available in each category.</p>}
    {!error && points.length === 0 && !loading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="h-4 w-4" />No records with map pins yet.</p>}
  </div>;
}
