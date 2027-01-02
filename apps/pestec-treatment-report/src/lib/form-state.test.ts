import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clearOldDrafts, draftStore, technicianName } from './drafts';
import { cardsDone, doneSummary, errorMap, fixMessage, newFormLocation, pickEvidence, progressLine, putBack, reportSummary, stateFromVisit, submissionErrors, toggleChip, toSubmission, type FormLocation, type FormState, type SavedVisit } from './form-state';
import { earliestVisitDay, fitsNoneSeen, notesWithSpot, splitSpot, submissionSchema } from './pestec-form';

const formWith = (...cards: Array<Partial<FormLocation>>): FormState => ({
  visit: { visitType: 'Pulse baiting', dateResponded: '2026-12-20', pestecTechnician: 'Test Tech', overallNotes: '', photos: [] },
  locations: cards.map(card => newFormLocation({ structureType: 'Catch basin', location: '100 Main St', treated: 'Not baited', obstructed: false, standingWater: 'No', notes: 'Access was blocked', ...card })),
});
const sentBy = (state: FormState) => submissionSchema.parse(toSubmission(state)).locations[0]!;

describe('answers that are no longer on screen', () => {
  it('drops larvae after standing water goes back to No, with or without a level', () => {
    for (const mosquitoLevel of [null, 'High'] as const) {
      const sent = sentBy(formWith({ mosquitoesSeen: 'Larvae', mosquitoLevel }));
      assert.deepEqual([sent.mosquitoesSeen, sent.mosquitoLevel], [null, null]);
    }
  });
  it('keeps mosquitoes that are on screen, and still asks how many', () => {
    assert.equal(sentBy(formWith({ showMosquito: true, mosquitoesSeen: 'Adults', mosquitoLevel: 'Low' })).mosquitoesSeen, 'Adults');
    assert.equal(sentBy(formWith({ standingWater: 'Yes', mosquitoesSeen: 'Larvae', mosquitoLevel: 'High' })).mosquitoLevel, 'High');
    assert.equal(submissionSchema.safeParse(toSubmission(formWith({ standingWater: 'Yes', mosquitoesSeen: 'Larvae' }))).success, false);
  });
  it('drops bait answers after Not baited, even text that is not a number', () => {
    const sent = sentBy(formWith({ baitPlaced: '2 blocks', baitConsumed: '1', baitUnit: 'Blocks', baitProduct: 'Other', baitProductOther: 'X', baitEaten: '1-25%' }));
    assert.deepEqual([sent.baitPlaced, sent.baitConsumed, sent.baitUnit, sent.baitProduct, sent.baitProductOther, sent.baitEaten], [null, null, null, '', '', null]);
    assert.equal(submissionSchema.safeParse(toSubmission(formWith({ treated: 'Baited', baitPlaced: '2 blocks' }))).success, false);
  });
  it('drops obstruction details after No, and "replaced" when nothing is missing', () => {
    const sent = sentBy(formWith({ obstructionTypes: ['Other'], obstructionNotes: 'a car', missingHardware: ['None'], hardwareReplaced: true }));
    assert.deepEqual([sent.obstructionTypes, sent.obstructionNotes, sent.hardwareReplaced], [[], '', false]);
  });
});

describe('answers nobody has given yet', () => {
  it('starts a card with no structure, bait answer or obstruction answer', () => {
    const card = newFormLocation();
    assert.deepEqual([card.structureType, card.treated, card.obstructed], [null, null, null]);
  });
  it('asks for each of them before sending, and takes No as an answer', () => {
    const checked = submissionSchema.safeParse(toSubmission(formWith({ structureType: null, treated: null, obstructed: null })));
    const errors = checked.success ? {} : errorMap(checked.error.issues);
    assert.deepEqual(
      [errors['locations.0.structureType'], errors['locations.0.treated'], errors['locations.0.obstructed']],
      ['Pick what you treated or checked.', 'Say whether you baited it.', 'Say whether it was obstructed.'],
    );
    assert.equal(sentBy(formWith({ obstructed: false })).obstructed, false);
    assert.equal(sentBy(formWith({ obstructed: true, obstructionTypes: ['Parked vehicle'] })).obstructed, true);
  });
});

describe('the exact spot from DPH', () => {
  it('is saved with the notes and comes back apart from them', () => {
    const sent = sentBy(formWith({ exactSpot: 'NE corner, by the bus stop', notes: 'Lid is heavy\nTwo people' }));
    assert.equal(sent.notes, 'Spot from DPH: NE corner, by the bus stop\nLid is heavy\nTwo people');
    assert.deepEqual(splitSpot(sent.notes), { exactSpot: 'NE corner, by the bus stop', notes: 'Lid is heavy\nTwo people' });
  });
  it('leaves notes alone when there is no spot', () => {
    assert.equal(notesWithSpot('', 'Lid is heavy'), 'Lid is heavy');
    assert.deepEqual(splitSpot('Lid is heavy'), { exactSpot: '', notes: 'Lid is heavy' });
  });
});

it('the first visit day stays put when DPH sends a request again', () => {
  const createdAt = '2026-12-10T18:00:00Z';
  assert.equal(earliestVisitDay({ createdAt, sentToPestecAt: '2026-12-10T19:00:00Z' }), '2026-12-10');
  assert.equal(earliestVisitDay({ createdAt, sentToPestecAt: '2026-12-22T19:00:00Z' }), '2026-12-10');
  assert.equal(earliestVisitDay({ sentToPestecAt: '2026-12-23T01:00:00Z' }), '2026-12-22');
  assert.equal(earliestVisitDay({}), '');
});

it('opening a saved visit keeps a "None" for mosquitoes', () => {
  const visit = { visitType: 'Pulse baiting', dateResponded: '2026-12-20', pestecTechnician: 'T', overallNotes: '', photos: [], locations: [{ ...formWith({}).locations[0], latitude: null, longitude: null, baitPlaced: null, baitConsumed: null, mosquitoesSeen: 'None' }] } as unknown as SavedVisit;
  assert.equal(sentBy(stateFromVisit(visit)).mosquitoesSeen, 'None');
});

it('a visit saved from an invoice with Mosquitoes opens the question that asks which kind', () => {
  const visit = { visitType: 'Recurrent', dateResponded: '2026-12-20', pestecTechnician: 'T', overallNotes: '', photos: [], locations: [{ ...formWith({}).locations[0], latitude: null, longitude: null, baitPlaced: null, baitConsumed: null, standingWater: 'Not checked', mosquitoesSeen: '', evidence: ['Mosquitoes'] }] } as unknown as SavedVisit;
  assert.equal(stateFromVisit(visit).locations[0]!.showMosquito, true);
});

it('a saved visit opens with the answers it was sent with', () => {
  const place = {
    id: 'l1', location: '100 Main St', structureType: 'Catch basin', structureId: '100001', pucId: 'N-10001', latitude: 37.76, longitude: -122.42, treated: 'Baited', baitProduct: 'Other: Block X',
    baitPlaced: 4, baitConsumed: 0, baitUnit: 'Blocks', baitEaten: 'None eaten', evidence: ['Droppings'], obstructed: false, obstructionTypes: [], obstructionNotes: '',
    missingHardware: ['Wire'], hardwareReplaced: true, standingWater: 'No', mosquitoesSeen: 'Adults', mosquitoLevel: 'Low', photos: [{ url: 'https://uploads.zite.com/a.jpg', filename: 'a.jpg' }],
    notes: 'Spot from DPH: NW corner\nok', sortOrder: 1,
  };
  const visit = { id: 'v1', visitType: 'Pulse baiting', dateResponded: '2026-12-20', pestecTechnician: 'Test Tech', overallNotes: 'n', photos: [], locations: [place] } as unknown as SavedVisit;
  const sent = submissionSchema.parse(toSubmission(stateFromVisit(visit))).locations[0]!;
  assert.deepEqual([sent.baitProduct, sent.baitProductOther, sent.baitPlaced, sent.baitConsumed, sent.hardwareReplaced, sent.mosquitoesSeen, sent.mosquitoLevel, sent.notes, sent.photos.length, sent.structureId, sent.pucId],
    ['Other', 'Block X', 4, 0, true, 'Adults', 'Low', place.notes, 1, '100001', 'N-10001']);
});

const fakeStorage = () => {
  const items = new Map<string, string>();
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
};

describe('drafts on the phone', () => {
  const draft = (name: string) => ({ state: { ...formWith({}), visit: { ...formWith({}).visit, pestecTechnician: name } }, submissionKey: name });
  it('keeps a new report and each correction apart', () => {
    const store = draftStore(fakeStorage(), 'R1', 1);
    store.saveReport(draft('new'));
    store.saveEdit('v1', draft('one'));
    store.saveEdit('v2', draft('two'));
    assert.equal(store.openEdit(), 'v2');
    assert.deepEqual([store.report()?.submissionKey, store.edit('v1')?.submissionKey, store.edit('v2')?.submissionKey], ['new', 'one', 'two']);
    store.clearEdit('v2');
    assert.deepEqual([store.openEdit(), store.edit('v2'), store.edit('v1')?.submissionKey, store.report()?.submissionKey], [null, undefined, 'one', 'new']);
  });
  it('reads a broken draft as none, and survives storage that refuses to save', () => {
    const storage = fakeStorage();
    storage.items.set('pestec-draft:R1:1', '{oops');
    storage.items.set('pestec-draft:R1:1:edits', '7');
    const store = draftStore({ ...storage, setItem: () => { throw new Error('full'); } }, 'R1', 1);
    assert.deepEqual([store.report(), store.openEdit(), store.edit('v1')], [undefined, null, undefined]);
    store.saveReport(draft('new'));
  });
});

describe('old drafts on the phone', () => {
  const draft = { state: formWith({}), submissionKey: 'k' };
  const phone = () => { const store = fakeStorage(); return { ...store, key: (index: number) => [...store.items.keys()][index] ?? null, get length() { return store.items.size; } }; };
  const day = 86_400_000;
  const now = Date.parse('2026-12-25T18:00:00Z');
  it('go once their link has stopped, and others stay', () => {
    const store = phone();
    draftStore(store, 'OLD', 1, now - day).saveReport(draft);
    draftStore(store, 'OLD', 1, now - day).saveEdit('v1', draft);
    draftStore(store, 'R1', 1, now + day).saveReport(draft);
    technicianName(store).save('Sam Lee', now + day);
    store.items.set('something-else', '7');
    clearOldDrafts(store, now);
    assert.deepEqual([...store.items.keys()], ['pestec-draft:R1:1', 'pestec-technician', 'something-else']);
    assert.equal(technicianName(store).get(), 'Sam Lee');
    clearOldDrafts(store, now + 2 * day);
    assert.deepEqual([...store.items.keys()], ['something-else']);
    draftStore(store, 'R1', 1, now + day).saveReport(draft);
    assert.equal(draftStore(store, 'R1', 1, now + day).report()?.submissionKey, 'k');
  });
  it('from before this rule get as long as a link lasts', () => {
    const store = phone();
    store.items.set('pestec-draft:R1:1', JSON.stringify(draft));
    store.items.set('pestec-technician', '"Sam Lee"');
    clearOldDrafts(store, now);
    assert.equal(technicianName(store).get(), 'Sam Lee');
    assert.equal(draftStore(store, 'R1', 1).report()?.submissionKey, 'k');
    clearOldDrafts(store, now + 121 * day);
    assert.equal(store.items.size, 0);
  });
});

describe('the technician’s name on this phone', () => {
  it('is remembered after a report, and trimmed', () => {
    const name = technicianName(fakeStorage());
    assert.equal(name.get(), '');
    name.save('  Sam Lee ');
    assert.equal(name.get(), 'Sam Lee');
    // An empty name never replaces a saved one.
    name.save('   ');
    assert.equal(name.get(), 'Sam Lee');
  });
  it('reads as none when storage is broken or blocked', () => {
    const storage = fakeStorage();
    storage.items.set('pestec-technician', '{oops');
    assert.equal(technicianName(storage).get(), '');
    storage.items.set('pestec-technician', '42');
    assert.equal(technicianName(storage).get(), '');
    technicianName({ ...storage, setItem: () => { throw new Error('full'); } }).save('Sam Lee');
  });
});

describe('putting a removed card back', () => {
  const [a, b, c] = formWith({}, {}, {}).locations as [FormLocation, FormLocation, FormLocation];
  it('goes back where it was', () => {
    assert.deepEqual(putBack([a, c], b, 1, 10).map(card => card.key), [a.key, b.key, c.key]);
  });
  it('goes last when the cards after it are gone', () => {
    assert.deepEqual(putBack([a], c, 5, 10).map(card => card.key), [a.key, c.key]);
  });
  it('is not added twice', () => {
    const cards = [a, b];
    assert.equal(putBack(cards, b, 0, 10), cards);
  });
  it('stays out when the report is already full', () => {
    const cards = [a, c];
    assert.equal(putBack(cards, b, 1, 2), cards);
  });
});

describe('which cards are done', () => {
  it('counts a card with every needed answer', () => {
    assert.deepEqual(cardsDone(formWith({}, {})), [true, true]);
  });
  it('leaves out a card that still needs an answer', () => {
    assert.deepEqual(cardsDone(formWith({}, { obstructed: null }, { treated: 'Baited' })), [true, false, false]);
  });
  it('does not wait for the questions about the visit', () => {
    const form = formWith({});
    assert.deepEqual(cardsDone({ ...form, visit: { ...form.visit, visitType: null, pestecTechnician: '' } }), [true]);
  });
});

describe('the message when Send finds answers to fix', () => {
  it('says how many', () => {
    assert.equal(fixMessage(1), '1 answer needs a fix. It is marked in red.');
    assert.equal(fixMessage(3), '3 answers need a fix. They are marked in red.');
  });
});

describe('the summary after a report is sent', () => {
  it('counts the locations and the ones baited', () => {
    assert.equal(doneSummary([{ treated: 'Baited' }, { treated: 'Not baited' }, { treated: 'Baited' }]), '3 locations, 2 baited');
    assert.equal(doneSummary([{ treated: 'Not baited' }]), '1 location, 0 baited');
  });
});

describe('the summary Pestec can copy', () => {
  it('lists the product and amounts, or why a place was not baited', () => {
    const state: FormState = {
      visit: { visitType: 'Initial baiting', dateResponded: '2026-12-25', pestecTechnician: 'Sam', overallNotes: '', photos: [] },
      locations: [
        newFormLocation({ structureType: 'Catch basin', location: '1 Main St', treated: 'Baited', baitProduct: 'Other', baitProductOther: 'Block X', baitPlaced: '4', baitConsumed: '0', baitUnit: 'Blocks' }),
        newFormLocation({ structureType: 'Burrow', location: '3 Main St', treated: 'Baited', baitProduct: 'Block Y' }),
        newFormLocation({ structureType: 'Burrow', location: '5 Main St', treated: 'Not baited', notes: 'Already treated.' }),
      ],
    };
    assert.equal(reportSummary(state, { requestNumber: 'SBR-1', location: '1 Main St' }), [
      'SBR-1 · 1 Main St',
      'Initial baiting · 2026-12-25 · Sam',
      '1. Catch basin, 1 Main St: Baited. Block X, placed 4 Blocks, consumed 0 Blocks',
      '2. Tree well burrow, 3 Main St: Baited. Block Y',
      '3. Tree well burrow, 5 Main St: Not baited. Already treated.',
    ].join('\n'));
  });
});

describe('knowing a draft was saved', () => {
  const draft = { state: formWith({}), submissionKey: 'k' };
  it('says yes when the phone kept it', () => {
    const store = draftStore(fakeStorage(), 'R1', 1);
    assert.equal(store.saveReport(draft), true);
    assert.equal(store.saveEdit('v1', draft), true);
  });
  it('says no when the phone is full or blocks storage', () => {
    const full = { getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error('QuotaExceededError'); } };
    const store = draftStore(full, 'R1', 1);
    assert.equal(store.saveReport(draft), false);
    assert.equal(store.saveEdit('v1', draft), false);
  });
});

describe('the progress line by the Send button', () => {
  it('says how many locations are done', () => {
    assert.equal(progressLine([true, false, true]), '2 of 3 locations done');
    assert.equal(progressLine([false]), '0 of 1 location done');
  });
});

describe('what Send asks for', () => {
  const blank = { structureType: 'Catch basin', treated: 'Baited', obstructed: null, standingWater: null, notes: '' } as const;
  const asked = (state: FormState) => Object.keys(submissionErrors(toSubmission(state))).sort();
  it('lists every problem on a card at once, not the plain answers first', () => {
    assert.deepEqual(asked(formWith(blank)), ['baitConsumed', 'baitEaten', 'baitPlaced', 'baitProduct', 'baitUnit', 'obstructed', 'standingWater'].map(field => `locations.0.${field}`));
    // zod alone stops at the plain answer.
    const zod = submissionSchema.safeParse(toSubmission(formWith(blank)));
    assert.deepEqual(zod.success ? [] : zod.error.issues.map(issue => issue.path.join('.')), ['locations.0.obstructed']);
  });
  it('asks a first visit for less, and nothing once the card is filled in', () => {
    const first = (card: Partial<FormLocation>): FormState => { const state = formWith(card); return { ...state, visit: { ...state.visit, visitType: 'Initial baiting' } }; };
    assert.deepEqual(asked(first(blank)), ['baitPlaced', 'baitProduct', 'baitUnit', 'obstructed', 'standingWater'].map(field => `locations.0.${field}`));
    const filled = first({ ...blank, obstructed: false, standingWater: 'No', baitProduct: 'Contrac', baitPlaced: '8', baitUnit: 'oz', baitEaten: '1-25%', baitConsumed: '2' });
    assert.deepEqual(asked(filled), []);
    assert.deepEqual([sentBy(filled).baitEaten, sentBy(filled).baitConsumed], [null, null]);
  });
  it('keeps the message of the plain answer when both checks name a question', () => {
    assert.equal(submissionErrors(toSubmission(formWith({ ...blank, latitude: 'abc' })))['locations.0.latitude'], 'Enter the latitude as a number.');
  });
  it('marks a card done only when nothing on it is left', () => {
    assert.deepEqual(cardsDone(formWith(blank, {})), [false, true]);
  });
});

describe('“Mosquitoes seen?” once it shows', () => {
  const key = 'locations.0.mosquitoesSeen';
  const message = (card: Partial<FormLocation>) => submissionErrors(toSubmission(formWith(card)))[key];
  it('has to be answered', () => {
    assert.equal(message({ standingWater: 'Yes' }), 'Pick what mosquitoes you saw, or None.');
    assert.deepEqual(cardsDone(formWith({ standingWater: 'Yes' })), [false]);
    assert.deepEqual(cardsDone(formWith({ standingWater: 'Yes', mosquitoesSeen: 'None' })), [true]);
  });
  it('is not asked while hidden', () => {
    assert.equal(message({ standingWater: 'No' }), undefined);
    assert.equal(message({ structureType: 'Burrow', standingWater: 'Yes' }), undefined);
  });
  it('is asked by the page only, so a report from an older page still saves', () => {
    assert.equal(submissionSchema.safeParse(toSubmission(formWith({ standingWater: 'Yes' }))).success, true);
  });
  it('is asked of a draft saved before it was required', () => {
    const items = new Map<string, string>();
    const store = draftStore({ getItem: name => items.get(name) ?? null, setItem: (name, value) => { items.set(name, value); }, removeItem: name => { items.delete(name); } }, 'rec1', 1);
    store.saveReport({ state: formWith({ standingWater: 'Yes' }), submissionKey: 'k' });
    const loaded = store.report();
    assert.ok(loaded);
    assert.equal(submissionErrors(toSubmission(loaded.state))[key], 'Pick what mosquitoes you saw, or None.');
  });
});

describe('evidence of activity, in the words of Pestec’s log sheet', () => {
  const card = newFormLocation({ structureType: 'Sewer manhole', location: '1 Main St', treated: 'Not baited', obstructed: false, standingWater: 'No', notes: 'Another reason. Test.', missingHardware: ['PVC bait station'] });
  const errors = (change: Partial<FormLocation>) => Object.keys(submissionErrors(toSubmission(formWithCard({ ...card, ...change })))).map(key => key.replace('locations.0.', ''));
  const formWithCard = (location: FormLocation): FormState => ({ visit: { visitType: 'Pulse baiting', dateResponded: '2026-12-20', pestecTechnician: 'T', overallNotes: '', photos: [] }, locations: [location] });

  it('carries a word down to the question it also answers, and back', () => {
    const noWire = pickEvidence(card, ['No wire']);
    assert.deepEqual(noWire.missingHardware, ['PVC bait station', 'Wire']);
    assert.deepEqual(pickEvidence({ ...card, ...noWire }, []).missingHardware, ['PVC bait station']);
    assert.equal(pickEvidence(card, ['Inaccessible']).obstructed, true);
    assert.equal(pickEvidence(card, ['Mosquitoes']).showMosquito, true);
    assert.deepEqual(pickEvidence(card, ['Droppings']), { evidence: ['Droppings'] });
  });

  it('keeps a missing wire when “None seen” is picked, in either order', () => {
    const tap = (value: FormLocation['evidence'], option: FormLocation['evidence'][number]) => toggleChip(value, option, 'None seen', fitsNoneSeen);
    assert.deepEqual(tap(['No wire', 'Droppings'], 'None seen'), ['No wire', 'None seen']);
    assert.deepEqual(tap(['None seen'], 'No wire'), ['None seen', 'No wire']);
    assert.deepEqual(tap(['None seen', 'No wire'], 'Droppings'), ['No wire', 'Droppings']);
    // "None" under Missing hardware still stands alone.
    assert.deepEqual(toggleChip(['Wire'], 'None', 'None'), ['None']);
    assert.deepEqual(toggleChip(['None'], 'Wire', 'None'), ['Wire']);
  });

  it('asks which mosquitoes, and refuses bait in a manhole nobody reached', () => {
    assert.deepEqual(errors({}), []);
    assert.deepEqual(errors({ evidence: ['Mosquitoes'], showMosquito: true }), ['mosquitoesSeen']);
    assert.deepEqual(errors({ evidence: ['Mosquitoes'], showMosquito: true, mosquitoesSeen: 'Larvae', mosquitoLevel: 'Low' }), []);
    assert.deepEqual(errors({ evidence: ['None seen', 'No wire'], missingHardware: ['Wire'] }), []);
    // What staff follow up on can't say the opposite.
    assert.deepEqual(errors({ evidence: ['No wire'] }), ['missingHardware']);
    assert.deepEqual(errors({ evidence: ['Inaccessible'] }), ['obstructed']);
    assert.deepEqual(errors({ evidence: ['None seen', 'Droppings'] }), ['evidence']);
    assert.ok(errors({ treated: 'Baited', evidence: ['Inaccessible'] }).includes('evidence'));
    // A burrow's card has neither word, so one left from before is dropped.
    assert.deepEqual(toSubmission(formWithCard({ ...card, structureType: 'Burrow', evidence: ['No wire', 'Droppings'] })).locations[0]!.evidence, ['Droppings']);
  });
});
