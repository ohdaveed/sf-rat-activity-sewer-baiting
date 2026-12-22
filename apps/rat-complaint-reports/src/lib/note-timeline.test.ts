import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildNoteTimeline, isLongNote, noteParagraphs } from './note-timeline';

const note = (id: string, noteDate: string, createdAt = '') => ({ id, noteDate, note: id, noteType: 'Field Note', createdAt });

describe('buildNoteTimeline', () => {
  it('sorts newest first and groups by year, with undated notes last', () => {
    const years = buildNoteTimeline([note('none', ''), note('old', '2024-09-04'), note('new', '2026-04-01'), note('mid', '2026-03-26')]);
    assert.deepEqual(years.map(item => [item.year, item.entries.map(entry => entry.note.id)]), [
      ['2026', ['new', 'mid']], ['2024', ['old']], ['Undated', ['none']],
    ]);
  });

  it('puts the latest entry first when dates match', () => {
    const [year] = buildNoteTimeline([note('first', '2026-04-01', '2026-04-01T09:00:00Z'), note('second', '2026-04-01', '2026-04-01T15:00:00Z')]);
    assert.deepEqual(year?.entries.map(entry => entry.note.id), ['second', 'first']);
  });

  it('reports only gaps of three whole months or more', () => {
    const gaps = (dates: string[]) => buildNoteTimeline(dates.map(date => note(date, date))).flatMap(year => year.entries.map(entry => entry.quietMonths));
    assert.deepEqual(gaps(['2026-02-13', '2024-11-19']), [14, 0]);
    assert.deepEqual(gaps(['2026-04-15', '2026-01-15']), [3, 0]);
    assert.deepEqual(gaps(['2026-04-14', '2026-01-15']), [0, 0]);
    assert.deepEqual(gaps(['2026-04-14', '']), [0, 0]);
  });
});

describe('note text', () => {
  it('splits paragraphs on blank lines and keeps single line breaks', () => {
    assert.deepEqual(noteParagraphs('Hello,\nthanks\n\n \nBye\n'), ['Hello,\nthanks', 'Bye']);
  });

  it('shortens only long notes', () => {
    assert.equal(isLongNote('Emailed owner.'), false);
    assert.equal(isLongNote('x'.repeat(281)), true);
    assert.equal(isLongNote('a\nb\nc\nd\ne'), true);
  });
});
