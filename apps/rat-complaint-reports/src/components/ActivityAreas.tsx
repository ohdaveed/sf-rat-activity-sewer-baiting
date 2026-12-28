import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { History, MapPin, Target } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { MAP_COLORS } from '../lib/map-pins';
import {
  AREA_MEASURES,
  AREA_MEASURE_LABELS,
  MAP_VIEWS,
  MIN_STABLE_RECORDS,
  NEIGHBORHOODS,
  breakLabels,
  cellBreaks,
  cellCorners,
  changeClass,
  changeLabel,
  classFor,
  rateBreaks,
  rateClass,
  type AreaMeasure,
  type AreaSummary,
  type MapView,
} from '../lib/map-areas';
import type { MapRange } from '../lib/activity-map.types';

/** Light to dark for more records. One hue, so it reads the same with any color vision. */
export const AREA_RAMP = ['#FBE3D6', '#F4B79A', '#E3825F', '#C55236', '#7F2A18'] as const;
/** Much fewer, fewer, about the same, more, much more. Blue and orange around a gray middle. */
export const CHANGE_RAMP = ['#2A60AF', '#9DB8E3', '#D9DDE3', '#EFA287', '#C55236'] as const;
const CHANGE_LABELS = ['Much fewer (50% or more down)', 'Fewer', 'About the same', 'More', 'Much more (50% or more up)'] as const;
/** A neighborhood with too few records for its rate to mean much. */
const TOO_FEW = '#D9DDE3';

export type AreaViewState = { view: MapView; measure: AreaMeasure; compare: boolean };

/** "last 30 days" and "the 30 days before", or "all time" with nothing before it. */
export type AreaPeriod = { now: string; before: string };
const cap = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}`;

const VIEW_LABELS: Record<MapView, string> = { grid: 'Grid', neighborhoods: 'Neighborhoods', pins: 'Pins' };

export function ViewPicker({ value, onChange }: { value: MapView; onChange: (view: MapView) => void }) {
  return (
    <div role="group" aria-label="Show as" className="grid shrink-0 grid-cols-[1fr_auto_1fr] gap-xs rounded border border-border bg-muted p-xs sm:grid-cols-[auto_auto_auto]">
      {MAP_VIEWS.map(option => {
        const active = option === value;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={`min-h-tap cursor-pointer rounded px-sm font-label text-label-md transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-md ${
              active ? 'bg-surface text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {VIEW_LABELS[option]}
          </button>
        );
      })}
    </div>
  );
}

/** What to count and whether to compare. Only shown for the grid and neighborhood views. */
export function AreaControls({
  state,
  onChange,
  compareNote,
}: {
  state: AreaViewState;
  onChange: (next: AreaViewState) => void;
  /** Why compare is off, such as for all time. Empty when it can be used. */
  compareNote: string;
}) {
  return (
    <div className="flex flex-wrap items-end gap-x-lg gap-y-sm">
      <label htmlFor="map-area-count" className="block min-w-48 flex-1 sm:flex sm:flex-none sm:items-center sm:gap-sm">
        <span className="mb-1 block font-label text-label-sm text-muted-foreground sm:mb-0">Count</span>
        <select
          id="map-area-count"
          value={state.measure}
          onChange={event => onChange({ ...state, measure: event.target.value as AreaMeasure })}
          className="min-h-tap w-full cursor-pointer rounded border border-input bg-surface px-md font-body text-body-md text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 sm:text-body-sm"
        >
          {AREA_MEASURES.map(measure => (
            <option key={measure} value={measure}>{AREA_MEASURE_LABELS[measure].option}</option>
          ))}
        </select>
      </label>
      <div>
        <label className="inline-flex min-h-tap cursor-pointer items-center gap-sm font-label text-label-md text-foreground has-[:disabled]:cursor-not-allowed has-[:disabled]:text-muted-foreground">
          <input
            type="checkbox"
            checked={state.compare && !compareNote}
            disabled={Boolean(compareNote)}
            onChange={event => onChange({ ...state, compare: event.target.checked })}
            aria-describedby={compareNote ? 'map-compare-note' : undefined}
            className="h-5 w-5 cursor-pointer accent-primary disabled:cursor-not-allowed"
          />
          Compare with the period before
        </label>
        {compareNote && <p id="map-compare-note" className="font-label text-label-sm text-muted-foreground">{compareNote}</p>}
      </div>
    </div>
  );
}

export type AreaShape = AreaSummary & { fill: string | null; className: number };

/** Colors each area for the current view, so the map, legend and table agree. */
export function useAreaShapes(summaries: AreaSummary[], options: { view: MapView; range: MapRange; compare: boolean }): {
  shapes: AreaShape[];
  rateLimits: number[];
} {
  const { view, range, compare } = options;
  return useMemo(() => {
    const stable = (s: AreaSummary) => s.now >= MIN_STABLE_RECORDS;
    const rateLimits = view === 'neighborhoods' ? rateBreaks(summaries.filter(stable).map(s => s.rate ?? 0)) : [];
    const breaks = cellBreaks(range);
    const shapes = summaries.map(summary => {
      if (compare) {
        const cls = changeClass(summary.now, summary.before);
        return { ...summary, className: cls, fill: CHANGE_RAMP[cls - 1] };
      }
      if (view === 'neighborhoods') {
        if (!summary.now) return { ...summary, className: 0, fill: null };
        if (!stable(summary)) return { ...summary, className: 0, fill: TOO_FEW };
        const cls = rateClass(summary.rate ?? 0, rateLimits);
        return { ...summary, className: cls, fill: AREA_RAMP[cls - 1] };
      }
      const cls = classFor(summary.now, breaks);
      return { ...summary, className: cls, fill: cls ? AREA_RAMP[cls - 1] : null };
    });
    return { shapes, rateLimits };
  }, [summaries, view, range, compare]);
}

/** Draws the cells or neighborhoods on the Google map and reports clicks. */
export function useAreaPolygons(
  map: google.maps.Map | null,
  options: { ready: boolean; view: MapView; compare: boolean; shapes: AreaShape[]; selectedKey: string | null; onSelect: (key: string) => void },
) {
  const { ready, view, compare, shapes, selectedKey, onSelect } = options;
  useEffect(() => {
    if (!ready || !map || view === 'pins') return;
    const byKey = new Map(shapes.map(shape => [shape.key, shape]));
    const polygons: google.maps.Polygon[] = [];
    // A darker edge keeps the palest cells readable on the light basemap.
    const cellEdge = compare ? '#5C6470' : '#9A3B22';
    const add = (key: string, paths: google.maps.LatLngLiteral[][], fill: string | null, outline: boolean) => {
      const selected = key === selectedKey;
      const polygon = new google.maps.Polygon({
        map,
        paths,
        clickable: Boolean(byKey.get(key)),
        fillColor: fill ?? '#FFFFFF',
        fillOpacity: fill ? 0.72 : 0,
        strokeColor: selected ? MAP_COLORS.selectedStroke : outline ? '#5C6470' : cellEdge,
        strokeOpacity: selected ? 1 : outline ? 0.7 : 0.6,
        strokeWeight: selected ? 3 : 1,
        zIndex: selected ? 20 : 10,
      });
      if (byKey.get(key)) polygon.addListener('click', () => onSelect(key));
      polygons.push(polygon);
    };
    if (view === 'neighborhoods') {
      for (const n of NEIGHBORHOODS) {
        const shape = byKey.get(n.name);
        add(n.name, n.rings.map(ring => ring.map(([lng, lat]) => ({ lat, lng }))), shape?.fill ?? null, true);
      }
    } else {
      for (const shape of shapes) {
        if (shape.fill) add(shape.key, [cellCorners(shape.key)], shape.fill, false);
      }
    }
    return () => polygons.forEach(polygon => polygon.setMap(null));
  }, [map, ready, view, compare, shapes, selectedKey, onSelect]);
}

function Chip({ color, label, pattern = false }: { color: string; label: string; pattern?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="h-3.5 w-5 shrink-0 rounded-sm border border-black/15"
        style={{ backgroundColor: color, ...(pattern ? { backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 3px, rgba(0,0,0,.18) 3px 4px)' } : {}) }}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  );
}

export function AreaLegend({
  view,
  measure,
  range,
  compare,
  rateLimits,
  period,
}: {
  view: MapView;
  measure: AreaMeasure;
  range: MapRange;
  compare: boolean;
  rateLimits: number[];
  period: AreaPeriod;
}) {
  const { plural } = AREA_MEASURE_LABELS[measure];
  if (compare) {
    return (
      <>
        <span className="font-medium text-foreground">{`${cap(plural)}, ${period.now} against ${period.before}:`}</span>
        {CHANGE_RAMP.map((color, i) => <Chip key={color} color={color} label={CHANGE_LABELS[i]} />)}
        <span>Fewer than {MIN_STABLE_RECORDS} records in both periods count as about the same.</span>
      </>
    );
  }
  if (view === 'neighborhoods') {
    const labels = rateLimits.length
      ? rateLimits.map((limit, i) => (i === 0 ? `Up to ${fmtRate(limit)}` : `${fmtRate(rateLimits[i - 1])}–${fmtRate(limit)}`)).concat(`Over ${fmtRate(rateLimits[rateLimits.length - 1])}`)
      : [];
    return (
      <>
        <span className="font-medium text-foreground">{`${cap(plural)} per square mile, ${period.now}:`}</span>
        {labels.map((label, i) => <Chip key={label} color={AREA_RAMP[i]} label={label} />)}
        <Chip color={TOO_FEW} label={`Fewer than ${MIN_STABLE_RECORDS}: too few to rate`} />
      </>
    );
  }
  return (
    <>
      <span className="font-medium text-foreground">{`${cap(plural)} per cell (about 3 blocks), ${period.now}:`}</span>
      {breakLabels(cellBreaks(range)).map((label, i) => <Chip key={label} color={AREA_RAMP[i]} label={label} />)}
    </>
  );
}

const fmtRate = (rate: number) => (rate >= 100 ? Math.round(rate).toLocaleString() : rate >= 10 ? rate.toFixed(0) : rate.toFixed(1));

function changeText(summary: AreaSummary): string {
  if (summary.now + summary.before < MIN_STABLE_RECORDS) return `${changeLabel(summary.now, summary.before)} (too few to compare)`;
  return changeLabel(summary.now, summary.before);
}

/** Numbers for the picked area, or a hint when nothing is picked. */
export function AreaPanel({
  view,
  measure,
  compare,
  period,
  area,
  totals,
  isSupervisor,
  onShowPins,
  onClose,
}: {
  view: MapView;
  measure: AreaMeasure;
  compare: boolean;
  period: AreaPeriod;
  area: AreaShape | null;
  totals: { now: number; before: number; areas: number };
  isSupervisor: boolean;
  onShowPins: (area: AreaShape) => void;
  onClose: () => void;
}) {
  const labels = AREA_MEASURE_LABELS[measure];
  const unit = view === 'grid' ? 'cell' : 'neighborhood';
  if (!area) {
    return (
      <section aria-labelledby="area-panel-heading" className="rounded-lg border bg-surface p-lg panel-shadow">
        <h2 id="area-panel-heading" className="font-headline text-headline-sm">Citywide, {period.now}</h2>
        <p className="mt-sm font-headline text-headline-lg tabular-nums">{totals.now.toLocaleString()}</p>
        <p className="font-body text-body-sm tabular-nums text-muted-foreground">
          {totals.now === 1 ? labels.one : labels.plural} in {totals.areas.toLocaleString()} {totals.areas === 1 ? unit : `${unit}s`}
          {compare && ` · ${totals.before.toLocaleString()} in ${period.before}`}
        </p>
        <p className="mt-md font-body text-body-sm text-muted-foreground">Tap a {unit} on the map, or a row in the table below, to see its numbers.</p>
      </section>
    );
  }
  const max = Math.max(1, ...area.weeks);
  const levelTotal = area.levels.Low + area.levels.Moderate + area.levels.High;
  const weekText = area.weeks.join(', ');
  return (
    <section aria-labelledby="area-panel-heading" className="rounded-lg border bg-surface p-lg panel-shadow">
      <div className="flex items-start justify-between gap-sm">
        <div className="min-w-0">
          <h2 id="area-panel-heading" tabIndex={-1} className="font-headline text-headline-sm focus:outline-none">{area.name}</h2>
          <p className="font-label text-label-sm tabular-nums text-muted-foreground">
            {view === 'grid'
              ? `Grid cell, about 3 blocks across${area.neighborhood ? ` · ${area.neighborhood}` : ''}`
              : `Neighborhood · ${(area.squareMiles ?? 0).toFixed(2)} sq mi`}
          </p>
        </div>
        <Button type="button" variant="ghost" className="min-h-tap shrink-0 rounded px-md font-label text-label-md" onClick={onClose}>Close</Button>
      </div>

      <dl className="mt-md grid grid-cols-2 gap-md font-body text-body-sm">
        <div>
          <dt className="font-label text-label-sm text-muted-foreground">{cap(period.now)}</dt>
          <dd className="font-headline text-headline-md tabular-nums">{area.now.toLocaleString()}</dd>
          <dd className="font-label text-label-sm text-muted-foreground">{area.now === 1 ? labels.one : labels.plural}</dd>
        </div>
        {compare ? (
          <div>
            <dt className="font-label text-label-sm text-muted-foreground">{cap(period.before)}</dt>
            <dd className="font-headline text-headline-md tabular-nums">{area.before.toLocaleString()}</dd>
            <dd className="font-label text-label-sm text-muted-foreground">{changeText(area)}</dd>
          </div>
        ) : view === 'neighborhoods' ? (
          <div>
            <dt className="font-label text-label-sm text-muted-foreground">Per square mile</dt>
            <dd className="font-headline text-headline-md tabular-nums">{area.now >= MIN_STABLE_RECORDS ? fmtRate(area.rate ?? 0) : '—'}</dd>
            <dd className="font-label text-label-sm tabular-nums text-muted-foreground">{area.now >= MIN_STABLE_RECORDS ? 'rate' : `Too few to rate (under ${MIN_STABLE_RECORDS})`}</dd>
          </div>
        ) : null}
      </dl>

      {measure !== 'complaints' && levelTotal > 0 && (
        <div className="mt-lg">
          <h3 className="font-label text-label-sm text-muted-foreground">Activity level</h3>
          <ul className="mt-1.5 space-y-1.5">
            {(['Low', 'Moderate', 'High'] as const).map(level => (
              <li key={level} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-sm font-body text-body-sm">
                <span>{level}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${(area.levels[level] / levelTotal) * 100}%`, backgroundColor: MAP_COLORS[level.toLowerCase() as 'low' | 'moderate' | 'high'] }}
                  />
                </span>
                <span className="text-right font-mono text-mono-sm tabular-nums">{area.levels[level]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-lg">
        <h3 className="font-label text-label-sm text-muted-foreground">Each week, last 12 weeks</h3>
        <svg viewBox="0 0 120 40" preserveAspectRatio="none" className="mt-1.5 h-12 w-full" role="img" aria-label={`${labels.plural} each week, oldest first: ${weekText}`}>
          {area.weeks.map((count, i) => {
            const height = count ? Math.max(3, (count / max) * 36) : 0;
            return (
              <g key={i}>
                <rect x={i * 10 + 1} y={0} width={8} height={40} fill="transparent">
                  <title>{`${count} ${count === 1 ? labels.one : labels.plural}, ${12 - i === 1 ? 'this week' : `${12 - i - 1} weeks ago`}`}</title>
                </rect>
                <rect x={i * 10 + 1} y={40 - height} width={8} height={height} rx={2} fill={i === 11 ? MAP_COLORS.brand : '#9DB8E3'} />
              </g>
            );
          })}
          <line x1={0} x2={120} y1={39.5} y2={39.5} stroke="currentColor" strokeOpacity={0.25} />
        </svg>
        <div className="flex justify-between font-label text-[11px] tabular-nums text-muted-foreground"><span>12 weeks ago</span><span>This week</span></div>
      </div>

      <div className="mt-lg flex flex-wrap gap-sm">
        <Button type="button" variant="outline" className="min-h-tap rounded font-label text-label-md" onClick={() => onShowPins(area)}>
          <MapPin className="h-4 w-4" aria-hidden="true" />Show pins here
        </Button>
        {view === 'grid' && (
          <Button asChild variant="outline" className="min-h-tap rounded font-label text-label-md">
            <Link to="/map/history" search={{ lat: area.center.lat, lng: area.center.lng }}><History className="h-4 w-4" aria-hidden="true" />Area history</Link>
          </Button>
        )}
        {view === 'grid' && isSupervisor && (
          <Button asChild className="min-h-tap rounded font-label text-label-md">
            <Link to="/map/request" search={{ lat: area.center.lat, lng: area.center.lng }}><Target className="h-4 w-4" aria-hidden="true" />Request baiting here</Link>
          </Button>
        )}
      </div>
    </section>
  );
}

/** A row's share of the largest value, in the row's color on the map and its key. The number beside it says the same. */
function ValueBar({ value, max, color }: { value: number; max: number; color: string | null }) {
  return (
    <span className="block h-3 w-16 shrink-0 sm:w-32" aria-hidden="true">
      <span className="block h-full min-w-2 rounded-r-sm border border-black/15" style={{ width: `${(value / max) * 100}%`, backgroundColor: color ?? 'transparent' }} />
    </span>
  );
}

/** The same numbers as the map, as a table, for keyboards, screen readers and anyone who'd rather read than look. */
export function AreaTable({
  view,
  measure,
  compare,
  period,
  shapes,
  selectedKey,
  onSelect,
}: {
  view: MapView;
  measure: AreaMeasure;
  compare: boolean;
  period: AreaPeriod;
  shapes: AreaShape[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const labels = AREA_MEASURE_LABELS[measure];
  const rows = useMemo(() => {
    const withRecords = shapes.filter(shape => shape.now > 0 || (compare && shape.before > 0));
    if (view === 'neighborhoods' && !compare) {
      const stable = (s: AreaShape) => s.now >= MIN_STABLE_RECORDS;
      return [...withRecords].sort((a, b) => Number(stable(b)) - Number(stable(a)) || (b.rate ?? 0) - (a.rate ?? 0) || b.now - a.now);
    }
    return [...withRecords].sort((a, b) => b.now - a.now || b.before - a.before || a.key.localeCompare(b.key));
  }, [shapes, view, compare]);
  const shown = showAll ? rows : rows.slice(0, 10);
  const unit = view === 'grid' ? 'cells' : 'neighborhoods';
  // The bar goes beside the number the map colors: the count in a cell, the rate in a neighborhood. A change can be
  // up or down, so comparing keeps the plain swatch.
  const maxCount = Math.max(1, ...rows.map(row => row.now));
  const rates = rows.filter(row => row.now >= MIN_STABLE_RECORDS).map(row => row.rate ?? 0);
  const maxRate = Math.max(...rates, 0) || 1;

  return (
    <section aria-labelledby="area-table-heading" className="rounded-lg border bg-surface panel-shadow">
      <div className="flex flex-wrap items-baseline justify-between gap-sm px-lg pt-lg">
        <h2 id="area-table-heading" className="font-headline text-headline-sm">
          {showAll || rows.length <= 10 ? `All ${unit}` : `Top 10 ${unit}`}: {labels.plural}, {period.now}
        </h2>
        <span className="font-label text-label-sm tabular-nums text-muted-foreground">{rows.length.toLocaleString()} {unit} with records</span>
      </div>
      {rows.length === 0 ? (
        <p className="px-lg pb-lg pt-sm font-body text-body-sm text-muted-foreground">No {labels.plural} match these filters, {period.now}.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="mt-sm w-full font-body text-body-sm">
            <thead className="text-left font-label text-label-sm text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-lg py-sm font-medium">{view === 'grid' ? 'Cell' : 'Neighborhood'}</th>
                <th scope="col" className={`py-sm text-right font-medium ${!compare && view === 'grid' ? 'pl-sm pr-lg' : 'px-sm'}`}>{cap(period.now)}</th>
                {compare && <th scope="col" className="px-sm py-sm text-right font-medium">Before</th>}
                {compare && <th scope="col" className="px-lg py-sm text-right font-medium">Change</th>}
                {!compare && view === 'neighborhoods' && <th scope="col" className="px-lg py-sm text-right font-medium">Per sq mi</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map(row => (
                <tr key={row.key} className={`border-b last:border-0 ${row.key === selectedKey ? 'bg-secondary' : ''}`}>
                  <th scope="row" className="px-sm py-0 text-left font-normal">
                    <button
                      type="button"
                      aria-pressed={row.key === selectedKey}
                      onClick={() => onSelect(row.key)}
                      className="flex min-h-tap w-full cursor-pointer items-center gap-sm rounded px-sm text-left font-label text-label-md text-link underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {compare && <span className="h-3 w-3 shrink-0 rounded-sm border border-black/15" style={{ backgroundColor: row.fill ?? 'transparent' }} aria-hidden="true" />}
                      <span className="min-w-0">
                        <span className="block truncate">{row.name}</span>
                        {view === 'grid' && row.neighborhood && <span className="block truncate font-label text-label-sm text-muted-foreground no-underline">{row.neighborhood}</span>}
                      </span>
                    </button>
                  </th>
                  <td className={`py-sm text-right font-mono text-mono-sm tabular-nums ${!compare && view === 'grid' ? 'pl-sm pr-lg' : 'px-sm'}`}>
                    {!compare && view === 'grid' ? (
                      <span className="flex items-center justify-end gap-sm">
                        <ValueBar value={row.now} max={maxCount} color={row.fill} />
                        <span className="min-w-8">{row.now.toLocaleString()}</span>
                      </span>
                    ) : row.now.toLocaleString()}
                  </td>
                  {compare && <td className="px-sm py-sm text-right font-mono text-mono-sm tabular-nums">{row.before.toLocaleString()}</td>}
                  {compare && <td className="px-lg py-sm text-right tabular-nums">{changeText(row)}</td>}
                  {!compare && view === 'neighborhoods' && (
                    <td className="px-lg py-sm text-right font-mono text-mono-sm tabular-nums">{row.now >= MIN_STABLE_RECORDS ? (
                      <span className="flex items-center justify-end gap-sm">
                        <ValueBar value={row.rate ?? 0} max={maxRate} color={row.fill} />
                        <span className="min-w-8">{fmtRate(row.rate ?? 0)}</span>
                      </span>
                    ) : (
                      <span className="flex items-center justify-end gap-sm font-sans text-label-sm text-muted-foreground">
                        <span className="h-3 w-3 shrink-0 rounded-sm border border-black/15" style={{ backgroundColor: row.fill ?? 'transparent' }} aria-hidden="true" />
                        Too few
                      </span>
                    )}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 10 && (
        <div className="px-lg py-sm">
          <Button type="button" variant="ghost" className="min-h-tap rounded font-label text-label-md tabular-nums text-link hover:text-link" onClick={() => setShowAll(all => !all)}>
            {showAll ? 'Show top 10 only' : `Show all ${rows.length.toLocaleString()} ${unit}`}
          </Button>
        </div>
      )}
    </section>
  );
}
