import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildNoteTimeline, isLongNote, noteParagraphs } from './note-timeline';

const note = (id: string, noteDate: string, createdAt = '') => ({ id, noteDate, note: id, noteType: 'Field Note', createdAt });

describe('buildNoteTimeline', () => {
  it('sorts newest first and groups by year, with undated notes last', () => {
    const years = buildNoteTimeline([note('none', ''), note('old', '2024-09-04'), note('new', '2026-04-01'), note('mid', '2026-03-26')]);
    assert.deepEqual(years.map(item => [item.year, item.notes.map(entry => entry.id)]), [
      ['2026', ['new', 'mid']], ['2024', ['old']], ['Undated', ['none']],
    ]);
  });

  it('puts the latest entry first when dates match', () => {
    const [year] = buildNoteTimeline([note('first', '2026-04-01', '2026-04-01T09:00:00Z'), note('second', '2026-04-01', '2026-04-01T15:00:00Z')]);
    assert.deepEqual(year?.notes.map(entry => entry.id), ['second', 'first']);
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
