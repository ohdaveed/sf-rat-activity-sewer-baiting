import type { FormLocation } from './form-state';
import { baitEatenChoices, BLOCKED, isBurrow, isBurrowReason, obstructionChoices, reasonOf, type WhyNot } from './pestec-form';

type Answers = Pick<FormLocation, 'notes' | 'obstructed' | 'obstructionTypes'>;

/** What they typed themselves, after the reason. */
const typedAfterReason = (notes: string) => notes.slice(reasonOf(notes)?.length ?? 0).replace(/^\.\s*/, '');

/** "Couldn't get to it" answered the obstruction question for them. Take that back, unless they said what blocked it. */
const takeBackObstructed = (row: Answers): Partial<Answers> =>
  (reasonOf(row.notes ?? '') === BLOCKED && row.obstructed && !row.obstructionTypes?.length ? { obstructed: null } : {});

/** Puts the reason at the start of the notes, in place of an earlier one, and keeps anything they typed. */
export function withReason(row: Answers, reason: WhyNot): Partial<Answers> {
  const typed = typedAfterReason(row.notes ?? '');
  return { ...takeBackObstructed(row), ...(reason === BLOCKED ? { obstructed: true } : {}), notes: `${reason}.${typed ? ` ${typed}` : ''}` };
}

/** Baiting a place after all drops the reason it wasn't. */
export function withTreated(row: Answers, treated: NonNullable<FormLocation['treated']>): Partial<Answers> & Pick<FormLocation, 'treated'> {
  if (treated !== 'Baited' || !reasonOf(row.notes ?? '')) return { treated };
  return { ...takeBackObstructed(row), treated, notes: typedAfterReason(row.notes ?? '') };
}

/**
 * Answers that only fit the kind of place the card was for. Changing a card away from a tree well burrow drops a
 * burrow-only reason, and changing it to one drops the answers about a lid or a bait station.
 */
export function withStructure(row: Answers & Pick<FormLocation, 'baitEaten'>, structureType: NonNullable<FormLocation['structureType']>): Partial<FormLocation> {
  if (!isBurrow(structureType)) return { structureType, ...(isBurrowReason(reasonOf(row.notes ?? '')) ? { notes: typedAfterReason(row.notes ?? '') } : {}) };
  return {
    structureType, structureId: '', pucId: '', missingHardware: [], hardwareReplaced: false, standingWater: null, mosquitoesSeen: null, mosquitoLevel: null, showMosquito: false,
    obstructionTypes: (row.obstructionTypes ?? []).filter(type => obstructionChoices(structureType).includes(type)),
    baitEaten: row.baitEaten && baitEatenChoices(structureType).includes(row.baitEaten) ? row.baitEaten : null,
  };
}
