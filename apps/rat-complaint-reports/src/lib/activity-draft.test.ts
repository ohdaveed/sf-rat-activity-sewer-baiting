import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { appliedAtOn, changeRecording, changeSeenTime, complaintPin, dayBefore, isBackdated, isUnanswered, localDay, newPin, phoneAtPin, pickSides, pickWaterSources, pinPayload, pinProblem, pinProblemAt, type DraftPin, pinTitle, putPinBack, readActivityDraft, saveActivityDraft, sendProblemMessage } from './activity-draft';

const now = new Date('2026-12-22T18:00:00.000Z');
const pin = () => newPin('pin-00001', { latitude: 37.76, longitude: -122.42 }, now);

const fourStar = { product: 'FourStar Briquet' as const, amount: '1' };
const cocoBear = { product: 'CocoBear Oil' as const, amount: '1.5' };

describe('logging a pin', () => {
  const basin = () => ({ ...pin(), pests: ['Rats' as const], treatmentPoint: 'Catch basin' as const, signs: ['Droppings' as const], signLevels: { Droppings: 'High' as const }, sides: ['NW corner' as const], photoSkipped: true });
  const water = () => ({ ...pin(), pests: ['Mosquitoes' as const], seenNow: true, standingWater: 'Yes' as const, waterSources: ['Bucket' as const], lifeStages: ['Larvae' as const], mosquitoLevel: 'High' as const, pesticideApplied: 'No' as const });
  it('asks when mosquitoes were seen unless the phone was at the pin, and refuses the future', () => {
    const now = new Date(2026, 11, 22, 12).getTime();
    const here = water();
    assert.equal(pinProblem(here, 0, now), '');
    const live = pinPayload(here, 'group-0001');
    assert.deepEqual([live.mosquitoReportType, live.mosquitoObservedAt, live.dateObserved], ['Field visit', here.loggedAt, here.dateObserved]);
    // A pin dropped from a desk isn't stamped as seen now until the technician says so.
    assert.equal(pinProblem({ ...here, seenNow: false }, 0, now), 'Say when you saw the mosquitoes: tap "Seen just now", or enter the date and time.');
    const late = { ...here, seenNow: false, dateObserved: '2026-12-20' };
    assert.equal(pinProblem(late, 0, now), 'Enter the time the mosquitoes were seen.');
    assert.equal(pinProblem({ ...here, seenNow: false, seenTime: '13:00', dateObserved: localDay(now) }, 0, now), 'The time seen can’t be in the future.');
    const ready = { ...late, seenTime: '21:30' };
    assert.equal(pinProblem(ready, 0, now), '');
    const sent = pinPayload(ready, 'group-0001');
    assert.deepEqual([sent.mosquitoReportType, sent.mosquitoObservedAt, sent.dateObserved], ['Backdated report', new Date(2026, 11, 20, 21, 30).toISOString(), '2026-12-20']);
    // An earlier time on the same day is backdated too.
    assert.equal(pinPayload({ ...here, seenTime: '06:15' }, 'group-0001').mosquitoReportType, 'Backdated report');
    // One day for the whole pin: rats on it share it.
    assert.equal(pinPayload({ ...ready, pests: ['Rats', 'Mosquitoes'] }, 'group-0001').dateObserved, '2026-12-20');
  });
  it('lets any pin carry the day it was seen, and refuses the future', () => {
    const now = new Date(2026, 11, 22, 12).getTime();
    const earlier = { ...basin(), dateObserved: '2026-12-20' };
    assert.equal(pinProblem(earlier, 0, now), '');
    assert.equal(pinPayload(earlier, 'group-0001').dateObserved, '2026-12-20');
    assert.equal(pinProblem({ ...basin(), dateObserved: '2026-12-23' }, 0, now), 'The date seen can’t be in the future.');
    assert.equal(pinProblem({ ...basin(), dateObserved: '' }, 0, now), 'Enter the date this was seen.');
    // Cockroaches and other pests can be backdated too.
    const roaches = { ...earlier, pests: ['Cockroaches' as const], roachPlaces: ['Catch basin' as const] };
    assert.equal(pinProblem(roaches, 0, now), '');
    assert.equal(pinProblem({ ...roaches, dateObserved: '' }, 0, now), 'Enter the date this was seen.');
    assert.equal(pinPayload(roaches, 'group-0001').dateObserved, '2026-12-20');
    assert.equal(readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [earlier] }))?.pins[0]?.dateObserved, '2026-12-20');
    assert.equal(readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [{ ...earlier, dateObserved: 'last week' }] }))?.pins[0]?.dateObserved, pin().dateObserved);
  });
  it('calls a pin backdated when it was seen before it was dropped', () => {
    assert.equal(isBackdated(basin()), false);
    assert.equal(isBackdated({ ...basin(), dateObserved: '2026-12-20' }), true);
    assert.equal(isBackdated({ ...water(), seenTime: '06:15' }), true);
    // A photo can add a capture time to a rat activity too.
    assert.equal(isBackdated({ ...basin(), seenTime: '06:15' }), true);
    assert.equal(pinPayload({ ...basin(), dateObserved: '2026-12-20', seenTime: '06:15' }, 'group-0001').activityObservedAt, new Date(2026, 11, 20, 6, 15).toISOString());
  });
  it('assumes standing water and still requires a mosquito water source', () => {
    const unanswered = { ...water(), standingWater: '' as const, waterSources: [] };
    assert.equal(pinProblem(unanswered), 'Choose the water source where mosquitoes were found.');
    assert.deepEqual(pickWaterSources(unanswered, ['Drain', 'Catch basin']), { standingWater: 'Yes', waterSources: ['Catch basin', 'Drain'] });
    assert.equal(pinProblem({ ...unanswered, ...pickWaterSources(unanswered, ['Bucket']) }), '');
    assert.equal(pinProblem({ ...unanswered, ...pickWaterSources(unanswered, ['Bucket']) }), '');
    assert.deepEqual(pickWaterSources(unanswered, []), { standingWater: '', waterSources: [] });
    const cleared = { ...water(), ...pickWaterSources(water(), []) };
    assert.equal(cleared.standingWater, 'Yes');
    assert.equal(pinProblem(cleared), 'Choose the water source where mosquitoes were found.');
  });
  it('always records standing water and the selected source for a mosquito log', () => {
    const pin = { ...water(), standingWater: 'No' as const, waterSources: ['Catch basin' as const], sides: ['NW corner' as const], photoSkipped: true };
    assert.equal(pinProblem(pin), '');
    const sent = pinPayload(pin, 'group-0001');
    assert.deepEqual([sent.mosquitoStandingWater, sent.standingWaterSource, sent.mosquitoLarvaeInCatchBasin], ['Yes', 'Catch basin', true]);
  });
  it('saves the name of a product under Other', () => {
    const treated = { ...water(), pesticideApplied: 'Yes' as const };
    assert.equal(pinProblem(treated), 'Choose the pesticide you applied.');
  });
  it('takes the phone to be at the pin within 100 feet, and not without GPS', () => {
    const point = { latitude: 37.76, longitude: -122.42 };
    assert.equal(phoneAtPin(point, point), true);
    assert.equal(phoneAtPin(point, { ...point, latitude: 37.77 }), false);
    assert.equal(phoneAtPin(point, null), false);
    assert.equal(phoneAtPin(point, { ...point, latitude: 37.761, accuracy: 500 }), false);
  });
  it('names the question each problem belongs to, so Send can go to it', () => {
    const question = (value: DraftPin) => pinProblemAt(value)?.question ?? null;
    assert.equal(question(pin()), 'pests');
    assert.equal(question({ ...basin(), dateObserved: '' }), 'when');
    assert.equal(question({ ...basin(), signs: [] }), 'signs');
    assert.equal(question({ ...basin(), sides: [] }), 'spot');
    assert.equal(question({ ...basin(), photos: [], photoSkipped: false }), null);
    assert.equal(question({ ...water(), waterSources: [] }), 'waterSources');
    assert.equal(question(basin()), null);
  });

  it('starts with a rat observation or pesticide application choice', () => {
    assert.equal(pinProblem(pin()), 'Choose what you are recording.');
  });
  it('records pesticide applications without adding a mosquito report', () => {
    const application = { ...pin(), pesticideOnly: true, pests: [], pesticides: [fourStar] };
    assert.equal(pinProblem(application), '');
    const payload = pinPayload(application, 'group-0001');
    assert.deepEqual([payload.pestsObserved, payload.pesticides, payload.mosquitoReportType], [[], [{ product: 'FourStar Briquet', registration: '83362-3-AA', amount: 1, unit: 'Briquets' }], undefined]);
    assert.equal(pinProblem({ ...application, pesticides: [] }), 'Choose the pesticide you applied.');
    const backdated = { ...application, dateObserved: '2026-12-20' };
    assert.equal(pinProblem(backdated), 'Enter the time it was applied.');
    // A time on another day would put the application in the wrong month's PUR totals.
    assert.equal(pinProblem({ ...backdated, appliedAt: '2026-12-21T10:00' }), 'Enter the time it was applied.');
    assert.equal(pinProblem({ ...backdated, appliedAt: '2026-12-20T10:00' }), '');
    assert.equal(pinPayload({ ...backdated, appliedAt: '2026-12-20T10:00' }, 'group-0001').pesticideAppliedAt, new Date(2026, 11, 20, 10, 0).toISOString());
    const sameDayPhotoTime = { ...application, appliedAt: '2026-12-22T10:00' };
    assert.equal(pinProblem(sameDayPhotoTime), '');
    assert.equal(pinPayload(sameDayPhotoTime, 'group-0001').activityObservedAt, new Date(2026, 11, 22, 10, 0).toISOString());
    // Clearing the photo's time to type another must not fall back to when the pin was dropped.
    assert.equal(pinProblem({ ...application, appliedAt: appliedAtOn('2026-12-22', '') }), 'Enter the time it was applied.');
  });
  it('keeps a photo time when the kind of activity is chosen after the photo', () => {
    const fromPhoto = { ...pin(), dateObserved: '2026-12-20', seenTime: '10:00' };
    const application = { ...fromPhoto, ...changeRecording(fromPhoto, true), pesticides: [fourStar] };
    assert.deepEqual([application.appliedAt, application.seenTime, pinProblem(application)], ['2026-12-20T10:00', '', '']);
    const rodent = { ...application, ...changeRecording(application, false) };
    assert.deepEqual([rodent.appliedAt, rodent.seenTime, rodent.pests], ['', '10:00', ['Rats']]);
    // Tapping the chosen answer again keeps a corrected time, and a date being changed doesn't lose the time.
    assert.deepEqual(changeRecording({ ...application, seenTime: '10:00', appliedAt: '2026-12-20T11:00' }, true), {});
    assert.equal(changeRecording({ ...application, dateObserved: '' }, false).seenTime, '10:00');
  });
  it('lets technicians log rodent observations without deciding what Pestec should treat', () => {
    assert.equal(pinProblem(basin()), '');
    assert.equal(pinProblem({ ...basin(), signs: [], signLevels: {} }), 'Choose at least one rodent sign.');
    assert.equal(pinProblem({ ...basin(), signLevels: {} }), 'Choose a level for Droppings.');
    assert.equal(pinProblem({ ...basin(), treatmentPoint: '', sides: [], photoSkipped: false }), '');
    assert.equal(pinProblem({ ...basin(), sides: [] }), 'Choose a corner or side of the street, or describe the spot.');
    assert.equal(pinProblem({ ...basin(), sides: [], exactSpot: 'Mid-street' }), '');
    assert.equal(pinProblem({ ...basin(), photoSkipped: false }), '');
    assert.equal(pinProblem({ ...basin(), photoSkipped: false, photos: [{ url: 'https://x.test/a.jpg', filename: 'a.jpg' }] }), '');
    assert.equal(pinProblem({ ...basin(), photoSkipped: false }, 1), '');
    for (const treatmentPoint of ['None', 'Not sure'] as const) assert.equal(pinProblem({ ...basin(), treatmentPoint, sides: [], photoSkipped: false }), '');
  });
  it('collects mosquito water source, life stage, level and any pesticide use', () => {
    assert.equal(pinProblem(water()), '');
    assert.equal(pinProblem({ ...water(), waterSources: [] }), 'Choose the water source where mosquitoes were found.');
    assert.equal(pinProblem({ ...water(), waterSources: ['Other'] }), 'Describe the water source.');
    assert.equal(pinProblem({ ...water(), lifeStages: [] }), 'Choose the mosquito life stage.');
    assert.equal(pinProblem({ ...water(), mosquitoLevel: '' }), 'Choose how many mosquitoes there are.');
    assert.equal(pinProblem({ ...water(), pesticideApplied: '' }), 'Say whether you applied pesticide.');
    const applied = { ...water(), pesticideApplied: 'Yes' as const };
    assert.equal(pinProblem({ ...applied, pesticides: [fourStar, { ...cocoBear, amount: '' }] }), 'Enter how much CocoBear Oil you applied, such as 1.5.');
    for (const pesticides of [[fourStar], [cocoBear], [fourStar, cocoBear]]) assert.equal(pinProblem({ ...applied, pesticides }), '');
  });
  it('asks where cockroaches are and what another pest was', () => {
    assert.equal(pinProblem({ ...pin(), pests: ['Cockroaches'] }), 'Say where the cockroaches are.');
    assert.equal(pinProblem({ ...pin(), pests: ['Cockroaches'], roachPlaces: ['Other'] }), 'Describe where the cockroaches are.');
    assert.equal(pinProblem({ ...pin(), pests: ['Cockroaches'], roachPlaces: ['Catch basin'] }), '');
    assert.equal(pinProblem({ ...pin(), pests: ['Other pest'] }), 'Say what the other pest was.');
    assert.equal(pinProblem({ ...pin(), pests: ['Other pest'], otherPest: 'Mice' }), '');
  });
  it('sends nothing hidden: answers for an unpicked pest stay on the phone', () => {
    const sent = pinPayload({ ...basin(), ...water(), roachPlaces: ['Catch basin'], otherPest: 'Mice' }, 'group-0001');
    assert.deepEqual([sent.signsObserved, sent.signLevels, sent.activityLevel, sent.exactSpot, sent.photoSkipped], [[], undefined, null, undefined, undefined]);
    // Nothing for Pestec, so it never waits in Review.
    assert.equal(sent.treatmentPoint, 'None');
    assert.deepEqual([sent.standingWaterSource, sent.mosquitoLifeStage, sent.mosquitoLevel, sent.pesticides], ['Bucket', ['Larvae'], 'High', undefined]);
    assert.deepEqual([sent.cockroachLocation, sent.otherPest], [undefined, undefined]);
    const rats = pinPayload({ ...basin(), lifeStages: ['Larvae'], mosquitoLevel: 'High', pesticides: [fourStar] }, 'group-0001');
    assert.deepEqual([rats.exactSpot, rats.treatmentPoint, rats.mosquitoLifeStage, rats.mosquitoLevel, rats.pesticides], ['NW corner', 'Catch basin', undefined, undefined, undefined]);
    const observation = pinPayload({ ...basin(), treatmentPoint: '' }, 'group-0001');
    assert.equal(observation.treatmentPoint, undefined);
  });
  it('asks for a corner and a photo when a catch basin treatment failure is logged', () => {
    const failed = { ...water(), waterSources: ['Catch basin' as const] };
    assert.equal(pinProblem(failed), 'Choose a corner or side of the street, or describe the spot.');
    assert.equal(pinProblem({ ...failed, sides: ['NW corner' as const] }), 'Add a photo, or tick "Couldn’t take a photo".');
    assert.equal(pinProblem({ ...failed, sides: ['NW corner' as const], photoSkipped: true }), '');
    assert.equal(pinPayload({ ...failed, sides: ['NW corner' as const] }, 'group-0001').exactSpot, 'NW corner');
    assert.equal(pinProblem({ ...failed, lifeStages: ['Egg raft', 'Adults'] }), '');
    assert.deepEqual(pinPayload({ ...failed, lifeStages: ['Larvae', 'Adults'] }, 'group-0001').mosquitoLifeStage, ['Larvae']);
  });
  it('takes several corners, and starts at one briquet for each', () => {
    const pin = { ...water(), waterSources: ['Catch basin' as const], pesticides: [fourStar, cocoBear], sides: ['NW corner' as const] };
    const four = { ...pin, ...pickSides(pin, ['SE corner', 'NW corner', 'NE corner', 'SW corner']) };
    assert.deepEqual(four.pesticides.map(item => item.amount), ['4', '1.5']);
    assert.equal(pinPayload(four, 'group-0001').exactSpot, 'NW corner, NE corner, SW corner, SE corner');
    const typed = { ...four, pesticides: [{ ...fourStar, amount: '3' }] };
    assert.equal(pickSides(typed, ['NW corner']).pesticides[0].amount, '3');
  });
  it('restores the corners, including the single one of an older draft', () => {
    const read = (extra: object) => readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [{ ...water(), sides: undefined, ...extra }] }))?.pins[0].sides;
    assert.deepEqual(read({ sides: ['NW corner', 'SE corner', 'nope'] }), ['NW corner', 'SE corner']);
    assert.deepEqual(read({ side: 'NE corner' }), ['NE corner']);
    assert.deepEqual(read({ sides: [] }), []);
  });
  it('dates pesticide on a backdated report, and refuses the future', () => {
    const late = { ...water(), seenNow: false, dateObserved: '2026-12-20', seenTime: '09:00', pesticideApplied: 'Yes' as const, pesticides: [fourStar] };
    const noon = new Date(2026, 11, 22, 12).getTime();
    assert.equal(pinProblem(late, 0, noon), '');
    assert.equal(pinProblem({ ...late, appliedAt: '2026-12-23T09:00' }, 0, noon), 'The time the pesticide was applied can’t be in the future.');
    assert.equal(pinPayload(late, 'group-0001').pesticideAppliedAt, undefined);
    assert.equal(pinPayload({ ...late, appliedAt: '2026-12-21T09:00' }, 'group-0001').pesticideAppliedAt, new Date(2026, 11, 21, 9).toISOString());
  });
  it('sends pesticide only when some was applied', () => {
    const answers = { ...water(), pesticides: [fourStar, cocoBear] };
    const applied = pinPayload({ ...answers, pesticideApplied: 'Yes' }, 'group-0001');
    assert.deepEqual(applied.pesticides?.map(item => [item.product, item.amount, item.unit]), [['FourStar Briquet', 1, 'Briquets'], ['CocoBear Oil', 1.5, 'fl oz']]);
    assert.equal(pinPayload({ ...answers, pesticideApplied: 'No' }, 'group-0001').pesticides, undefined);
  });
  it('keeps the catch basin flags older screens show', () => {
    const sent = pinPayload({ ...water(), pests: ['Mosquitoes', 'Cockroaches'], waterSources: ['Catch basin'], roachPlaces: ['Catch basin'] }, 'group-0001');
    assert.deepEqual([sent.mosquitoLarvaeInCatchBasin, sent.cockroachesInCatchBasin], [true, true]);
    assert.equal(pinPayload(water(), 'group-0001').mosquitoLarvaeInCatchBasin, false);
  });
  it('sends the exact spot only for a place to treat, and "Not sure" as nothing chosen', () => {
    const sent = pinPayload({ ...basin(), treatmentPoint: 'Not sure', sides: [], exactSpot: ' NW corner ' }, 'group-0001');
    assert.deepEqual([sent.treatmentPoint, sent.exactSpot, sent.photoSkipped], [undefined, undefined, undefined]);
    assert.equal(pinPayload({ ...basin(), exactSpot: ' by the bus stop ' }, 'group-0001').exactSpot, 'NW corner, by the bus stop');
    // A photo was added after the box was ticked.
    assert.equal(pinPayload({ ...basin(), photos: [{ url: 'https://x.test/a.jpg', filename: 'a.jpg' }] }, 'group-0001').photoSkipped, undefined);
  });
  it('restores the new answers, and opens a draft saved before they existed', () => {
    const saved = (over: object) => readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [{ ...pin(), ...over }] }))!.pins[0]!;
    const kept = saved({ treatmentPoint: 'Not sure', exactSpot: 'NW corner', photoSkipped: true });
    assert.deepEqual([kept.treatmentPoint, kept.exactSpot, kept.photoSkipped], ['Not sure', 'NW corner', true]);
    const { groupKey: _, pins: [plain] } = { groupKey: '', pins: [pin()] };
    const old = saved(Object.fromEntries(Object.keys(plain!).filter(key => !['id', 'loggedAt', 'latitude', 'longitude'].includes(key)).map(key => [key, undefined])));
    assert.deepEqual(old, pin());
    const answers = { ...water(), sides: ['North side' as const], waterOther: 'x', pesticides: [fourStar, cocoBear], appliedAt: '2026-12-21T09:00', roachPlaces: ['Other' as const], roachOther: 'y', otherPest: 'Mice' };
    assert.deepEqual(saved(answers), answers);
  });
  it('carries over a pin started on the old form', () => {
    const saved = (over: object) => readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [{ ...pin(), waterSources: undefined, ...over }] }))!.pins[0]!;
    assert.deepEqual(saved({ signs: ['Burrows'] }).pests, ['Rats']);
    assert.deepEqual(saved({ treatmentPoint: 'Burrow' }).pests, ['Rats']);
    const mice = saved({ pests: ['Mice'] });
    assert.deepEqual([mice.pests, mice.otherPest], [['Other pest'], 'Mice']);
    const flags = saved({ cockroachesInCatchBasin: true, mosquitoLarvaeInCatchBasin: true });
    assert.deepEqual([flags.pests, flags.roachPlaces, flags.waterSources, flags.lifeStages], [['Mosquitoes', 'Cockroaches'], ['Catch basin'], ['Catch basin'], ['Larvae']]);
  });
  it('builds a payload from nothing but the pin', () => {
    const payload = pinPayload(pin(), 'group-0001');
    assert.equal(payload.location, 'GPS 37.76000, -122.42000');
    assert.equal(payload.groupKey, 'group-0001');
    assert.equal(payload.complaintId, undefined);
    assert.equal(payload.activityLevel, null);
    assert.equal(payload.signLevels, undefined);
  });
  it('sends the highest level', () => {
    const payload = pinPayload({ ...basin(), location: '12 Main St', signs: ['Burrows', 'Droppings'], signLevels: { Burrows: 'Low', Droppings: 'High' } }, 'group-0001', 'c1');
    assert.equal(payload.activityLevel, 'High');
    assert.equal(payload.complaintId, 'c1');
  });
});

describe('readActivityDraft', () => {
  it('restores a session exactly', () => {
    const draft = { groupKey: 'group-0001', pins: [{ ...pin(), pests: ['Rats' as const], signs: ['Burrows' as const], signLevels: { Burrows: 'High' as const }, details: 'By the gate' }] };
    assert.deepEqual(readActivityDraft(JSON.stringify(draft)), draft);
  });
  it('reads when a pin was seen, also from a draft started on the older form', () => {
    const read = (saved: object) => readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [{ ...pin(), ...saved }] }))!.pins[0]!;
    const kept = read({ dateObserved: '2026-12-20', seenTime: '21:30', seenNow: true });
    assert.deepEqual([kept.dateObserved, kept.seenTime, kept.seenNow], ['2026-12-20', '21:30', true]);
    assert.equal(read({ seenTime: 'noon' }).seenTime, '');
    const old = read({ seenNow: undefined, seenTime: undefined, reportType: 'Backdated report', seenAt: '2026-12-20T21:30' });
    assert.deepEqual([old.dateObserved, old.seenTime, old.seenNow], ['2026-12-20', '21:30', false]);
    assert.equal(read({ seenNow: undefined, reportType: 'Field visit' }).seenNow, true);
    assert.equal(read({ seenNow: undefined, reportType: '' }).seenNow, false);
  });
  it('drops broken pins and ignores broken drafts', () => {
    const good = pin();
    const restored = readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [good, { ...good, latitude: 'x' }, null, { ...good, photos: [{ url: 'javascript:alert(1)', filename: 'a' }] }] }));
    assert.equal(restored?.pins.length, 2);
    assert.deepEqual(restored?.pins[1]?.photos, []);
    assert.equal(readActivityDraft('{nope'), null);
    assert.equal(readActivityDraft(JSON.stringify({ groupKey: 'group-0001', pins: [] })), null);
    assert.equal(pinTitle(good), 'GPS 37.76000, -122.42000');
  });
});

describe('putting a removed pin back', () => {
  const at = (id: string) => newPin(id, { latitude: 37.76, longitude: -122.42 }, now);
  const [a, b, c] = [at('pin-a'), at('pin-b'), at('pin-c')];
  it('goes back where it was', () => {
    assert.deepEqual(putPinBack([a, c], b, 1).map(item => item.id), ['pin-a', 'pin-b', 'pin-c']);
  });
  it('goes last when the pins after it were sent', () => {
    assert.deepEqual(putPinBack([], c, 2).map(item => item.id), ['pin-c']);
  });
  it('is not added twice', () => {
    const pins = [a, b];
    assert.equal(putPinBack(pins, b, 0), pins);
  });
});

describe('the message when Send finds a pin to fix', () => {
  it('names the first pin and what it needs', () => {
    assert.equal(sendProblemMessage(2, 'Choose what you saw.', 0), 'Pin 2: Choose what you saw.');
  });
  it('says how many other pins need a fix', () => {
    assert.equal(sendProblemMessage(1, 'Choose what you saw.', 1), 'Pin 1: Choose what you saw. 1 more pin needs a fix.');
    assert.equal(sendProblemMessage(1, 'Choose what you saw.', 3), 'Pin 1: Choose what you saw. 3 more pins need a fix.');
  });
});

describe('keeping unsent pins on the phone', () => {
  const phone = () => {
    const kept = new Map<string, string>();
    return { kept, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } };
  };
  const draft = () => ({ groupKey: 'group-0001', pins: [pin()] });
  it('says the pins were saved', () => {
    const store = phone();
    assert.equal(saveActivityDraft(store, 'k', draft()), true);
    assert.equal(readActivityDraft(store.kept.get('k') ?? null)?.pins.length, 1);
  });
  it('clears the saved copy once every pin is gone', () => {
    const store = phone();
    saveActivityDraft(store, 'k', draft());
    assert.equal(saveActivityDraft(store, 'k', { groupKey: 'group-0001', pins: [] }), true);
    assert.equal(store.kept.has('k'), false);
  });
  it('says so when the phone is full or blocks storage', () => {
    const full = { setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} };
    assert.equal(saveActivityDraft(full, 'k', draft()), false);
  });
});

describe('typing the time mosquitoes were seen', () => {
  const dropped = new Date(2026, 11, 22, 9, 5);
  const typed = (value: string, dateObserved = localDay(dropped)) => changeSeenTime({ ...newPin('pin-00009', { latitude: 37.76, longitude: -122.42 }, dropped), dateObserved }, value);
  it('takes the time the pin was dropped as seen just now, so the box keeps it', () => {
    assert.deepEqual(typed('09:05'), { seenTime: '', seenNow: true });
  });
  it('keeps any other time, and the same time on another day', () => {
    assert.deepEqual(typed('08:00'), { seenTime: '08:00' });
    assert.deepEqual(typed('09:05', '2026-12-21'), { seenTime: '09:05' });
  });
});

describe('a pin filled in from a complaint', () => {
  const complaint = { address: '101 Sample Street', crossStreet: 'Example Ave', zipCode: '94110', locationType: 'Residential', latitude: 37.76, longitude: -122.42 };
  it('starts with the complaint’s address and spot, and no answers', () => {
    const filled = complaintPin('pin-00001', complaint, now)!;
    assert.deepEqual(filled, { ...pin(), location: '101 Sample Street', crossStreet: 'Example Ave', zipCode: '94110', locationType: 'Residential' });
    assert.equal(pinProblem(filled, 0, now.getTime()), 'Choose what you are recording.');
  });
  it('needs a map pin on the complaint', () => {
    assert.equal(complaintPin('pin-00001', { ...complaint, latitude: null, longitude: null }, now), null);
  });
  it('isn’t unsent work until someone answers something', () => {
    const filled = complaintPin('pin-00001', { ...complaint, crossStreet: '' }, now)!;
    assert.equal(isUnanswered(filled, filled), true);
    assert.equal(isUnanswered({ ...filled, crossStreet: 'Example Ave' }, filled), true);
    assert.equal(isUnanswered({ ...filled, details: 'Droppings by the bins' }, filled), false);
    assert.equal(isUnanswered(filled, null), false);
  });
});

describe('dayBefore', () => {
  it('crosses months, years and the clock change', () => {
    assert.equal(dayBefore(new Date(2027, 0, 1, 0, 30)), '2026-12-31');
    assert.equal(dayBefore(new Date(2026, 10, 2, 0, 30)), '2026-11-01');
    assert.equal(dayBefore(new Date(2027, 2, 15, 0, 30)), '2027-03-14');
  });
});
