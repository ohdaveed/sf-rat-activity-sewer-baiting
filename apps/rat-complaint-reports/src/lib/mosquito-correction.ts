import { joinPlaces, LIFE_STAGES, sidesAndNote, STREET_SIDES, WATER_SOURCES, type LifeStage, type StandingWater, type StreetSide, type WaterSource } from './pest-details';
import { isTreatmentFailure, type PesticideCorrection } from './pesticide';
import type { SignLevel } from './sign-levels';

/** The mosquito answers that can be corrected, as they are saved. */
export type MosquitoAnswers = {
  observedAt: string;
  standingWater: string;
  /** The saved line, where a description can follow "Other: ". */
  waterSource: string;
  lifeStages: string[];
  level: string;
  exactSpot: string;
};

/** The same answers as the form shows them. */
export type MosquitoForm = {
  observedAt: string;
  standingWater: StandingWater | '';
  waterSources: WaterSource[];
  waterOther: string;
  lifeStages: LifeStage[];
  level: SignLevel | '';
  sides: StreetSide[];
  spotNote: string;
};

/** Undoes `joinPlaces`. Anything that isn't on the list opens as "Other", with its own words. */
export function splitWater(line: string): Pick<MosquitoForm, 'waterSources' | 'waterOther'> {
  const at = line.indexOf('Other: ');
  const listed = (at < 0 ? line : line.slice(0, at)).split(',').map(part => part.trim()).filter(Boolean);
  const unknown = listed.filter(part => !(WATER_SOURCES as readonly string[]).includes(part));
  const waterOther = [...unknown, at < 0 ? '' : line.slice(at + 'Other: '.length).trim()].filter(Boolean).join(', ');
  return { waterSources: WATER_SOURCES.filter(source => listed.includes(source) || (source === 'Other' && Boolean(waterOther))), waterOther };
}

/** Undoes `sidesAndNote`. */
export function splitSpot(spot: string): Pick<MosquitoForm, 'sides' | 'spotNote'> {
  const parts = spot.split(',').map(part => part.trim()).filter(Boolean);
  const isSide = (part: string) => STREET_SIDES.some(side => side.toLowerCase() === part.toLowerCase());
  return { sides: STREET_SIDES.filter(side => parts.some(part => part.toLowerCase() === side.toLowerCase())), spotNote: parts.filter(part => !isSide(part)).join(', ') };
}

export const toMosquitoForm = (saved: MosquitoAnswers, standingWater: StandingWater | '', level: SignLevel | ''): MosquitoForm => ({
  observedAt: saved.observedAt, standingWater, level,
  ...splitWater(saved.waterSource), ...splitSpot(saved.exactSpot),
  lifeStages: LIFE_STAGES.filter(stage => saved.lifeStages.includes(stage)),
});

export const toMosquitoAnswers = (form: MosquitoForm): MosquitoAnswers => ({
  observedAt: form.observedAt,
  standingWater: form.standingWater,
  waterSource: form.standingWater === 'Yes' ? joinPlaces(WATER_SOURCES.filter(source => form.waterSources.includes(source)), form.waterOther) : '',
  lifeStages: form.lifeStages,
  level: form.level,
  exactSpot: sidesAndNote(form.sides, form.spotNote),
});

/** What still needs fixing before the correction can be saved. The same rules as Log activity. */
export function mosquitoFormProblem(form: MosquitoForm, now = Date.now()): string {
  const seen = Date.parse(form.observedAt);
  if (Number.isNaN(seen)) return 'Enter when the mosquitoes were seen.';
  if (seen > now) return 'The time the mosquitoes were seen can’t be in the future.';
  if (!form.standingWater) return 'Say whether there is standing water.';
  if (form.standingWater === 'Yes' && !form.waterSources.length) return 'Say where the standing water is.';
  if (form.standingWater === 'Yes' && form.waterSources.includes('Other') && !form.waterOther.trim()) return 'Describe where the water is.';
  if (!form.lifeStages.length) return 'Choose the mosquito life stage.';
  if (!form.level) return 'Choose how many mosquitoes there are.';
  const answers = toMosquitoAnswers(form);
  return isTreatmentFailure(answers.waterSource, answers.lifeStages) && !answers.exactSpot ? 'Choose a corner or side of the street, or describe the spot.' : '';
}

const minute = (value: string) => { const time = Date.parse(value); return Number.isNaN(time) ? null : Math.floor(time / 60_000); };
/** The form shows no seconds, so times in the same minute are the same time. */
export const sameTime = (a: string, b: string) => minute(a) === minute(b);

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });
const stagesOf = (answers: MosquitoAnswers) => LIFE_STAGES.filter(stage => answers.lifeStages.includes(stage)).join(', ');

/** The history with this change added, or null when nothing changed. Only the answers that changed are listed. */
export function correctMosquito(saved: MosquitoAnswers, next: MosquitoAnswers, history: readonly PesticideCorrection[], by: { name: string; at: string }): PesticideCorrection[] | null {
  const time = (value: string) => (minute(value) === null ? '' : dateTime.format(new Date(value)));
  const rows: Array<[string, string, string, boolean]> = [
    ['Seen', time(saved.observedAt), time(next.observedAt), sameTime(saved.observedAt, next.observedAt)],
    ['Standing water', saved.standingWater, next.standingWater, saved.standingWater === next.standingWater],
    ['Water in', saved.waterSource, next.waterSource, saved.waterSource === next.waterSource],
    ['Life stage', stagesOf(saved), stagesOf(next), stagesOf(saved) === stagesOf(next)],
    ['Level', saved.level, next.level, saved.level === next.level],
    ['Where exactly', saved.exactSpot, next.exactSpot, saved.exactSpot === next.exactSpot],
  ];
  const changed = rows.filter(([, , , same]) => !same);
  if (!changed.length) return null;
  const line = (index: 1 | 2) => changed.map(row => `${row[0]}: ${row[index] || 'not recorded'}`).join(' · ');
  return [...history, { was: line(1), now: line(2), by: by.name, at: by.at }];
}
