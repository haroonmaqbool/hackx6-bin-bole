// The photo from the user's camera: who may take one, and what it may change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LINES,
  PHOTO_PLACE,
  PHOTO_SHOWS,
  UPDATE,
  addPhoto,
  cleanMarks,
  askAboutPhoto,
  intro,
  markPhoto,
  mayPhotograph,
  photoNews,
  situation,
  skip,
  suggestions,
  tap,
} from '../agent/index.js';
import { callWith, fire } from './helpers.js';

// A medical call whose first questions are all answered.
const medical = {
  emergency_type: 'medical',
  medical_kind: 'chest',
  patient: 'other',
  conscious: 'yes',
  breathing: 'yes',
  bleeding: 'no',
};
const accident = { emergency_type: 'accident' };
const photo = { id: 'a1', x: 0.5, y: 0.8 };

test('nobody is invited to take photos when they should be getting out or staying hidden', () => {
  assert.equal(mayPhotograph(callWith(medical)), true);
  assert.equal(mayPhotograph(callWith(accident, 'ringing')), true);
  assert.equal(mayPhotograph(callWith(fire)), false);
  assert.equal(mayPhotograph(callWith({ ...fire, trapped: 'yes' })), true);
  assert.equal(mayPhotograph(callWith({ emergency_type: 'violence' })), false);
  assert.equal(mayPhotograph(callWith({}, 'idle')), false);
  assert.equal(mayPhotograph(callWith(medical, 'rejected')), false);
  assert.throws(() => addPhoto(callWith(fire), photo));
});

test('the operator is told about a photo, now or when they pick up', () => {
  const live = callWith(medical);
  assert.deepEqual(addPhoto(live, photo), [UPDATE, LINES.photo]);
  assert.deepEqual(live.photo, { ...photo, marks: [] });
  const ringing = callWith(medical, 'ringing');
  assert.deepEqual(addPhoto(ringing, photo), []);
  assert.ok(intro(ringing).includes(LINES.photo));
  assert.ok(!intro(callWith(medical)).includes(LINES.photo));
});

test('a photo sent before the AI had answered is marked afterwards, as a guess of the camera', () => {
  const box = { kind: 'fire', x: 0, y: 0.2, w: 0.7, h: 0.3 };
  const state = callWith(medical);
  addPhoto(state, { id: 'a1' });
  assert.deepEqual(photoNews(state), [UPDATE, LINES.photoPlain]);
  assert.equal(markPhoto(state, 'a1', []), false);
  assert.equal(markPhoto(state, 'older', [box]), false); // the answer was about another photo
  assert.equal(state.photo.x, undefined);
  assert.equal(markPhoto(state, 'a1', [box]), true);
  const { x, y, region, sees } = state.photo;
  assert.deepEqual([x, y, region.manual, region.box, sees], [0.35, 0.35, false, true, undefined]);
  assert.ok(region.x >= 0 && region.x + region.w <= 1 && region.y + region.h <= 1);
  assert.deepEqual(photoNews(state), [UPDATE, LINES.photoAuto, LINES.photoGuess]); // never told as a fact
});

test('a place that somebody showed is never moved by the AI', () => {
  const state = callWith(medical);
  addPhoto(state, photo);
  assert.equal(markPhoto(state, photo.id, [{ kind: 'fire', x: 0, y: 0, w: 0.3, h: 0.3 }]), false);
  assert.deepEqual([state.photo.x, state.photo.y], [photo.x, photo.y]);
});

test('the flag must be inside the photo', () => {
  for (const bad of [{ x: 1.2 }, { x: -1 }, { y: NaN }, { y: undefined }])
    assert.throws(() => addPhoto(callWith(medical), { ...photo, ...bad }));
});

test('the highlighted area travels with the photo and never changes the caller’s facts', () => {
  const state = callWith({ ...medical });
  const region = { x: 0.3, y: 0.4, w: 0.4, h: 0.5, box: true, side: -1, manual: true };
  addPhoto(state, { ...photo, region: { ...region, extra: 'ignore' } });
  assert.deepEqual(state.photo.region, region);
  assert.deepEqual(state.facts, medical);
  for (const bad of [{ x: -0.1 }, { w: 0 }, { h: Infinity }, { y: '0.4' }, { w: 0.9 }, { h: 0.1 }]) {
    addPhoto(state, { ...photo, region: { ...region, ...bad } });
    assert.deepEqual(state.photo, { ...photo, marks: [] });
  }
});

test('what both models see in the marked box is told as a guess, with its place, and is never a fact', () => {
  const at = (x) => ({ x, y: 0.3, w: 0.3, h: 0.6, box: true, side: 1, manual: false });
  const sent = (x, sees, status) => {
    const state = callWith({ ...medical }, status);
    return { state, say: addPhoto(state, { ...photo, x: x + 0.1, region: at(x), sees }) };
  };
  const { state, say } = sent(0.05, 'person');
  assert.deepEqual(say, [UPDATE, LINES.photoHere, PHOTO_PLACE.left, PHOTO_SHOWS.person, LINES.photoGuess]);
  assert.deepEqual(state.facts, medical);
  assert.ok(sent(0.35, 'fire').say.includes(PHOTO_PLACE.middle));
  assert.ok(sent(0.65, 'vehicle').say.includes(PHOTO_PLACE.right));
  assert.equal(PHOTO_SHOWS.fire, PHOTO_SHOWS.smoke); // the models mix them up, so neither is claimed
  const early = sent(0.35, 'blood', 'ringing'); // nobody on the line yet: told in the opening
  assert.deepEqual(early.say, []);
  for (const line of [PHOTO_SHOWS.blood, LINES.photoGuess]) assert.ok(situation(early.state).includes(line));
});

test('the operator gets the percentage only with a guess, and never a full 100', () => {
  const region = { x: 0.3, y: 0.4, w: 0.4, h: 0.5, box: true, side: 1, manual: false };
  const match = (extra) => {
    const state = callWith({ ...medical });
    addPhoto(state, { ...photo, region, sees: 'fire', ...extra });
    return state.photo.match;
  };
  assert.equal(match({ match: 92 }), 92);
  for (const bad of [100, 0, -5, 61.5, NaN, '92']) assert.equal(match({ match: bad }), undefined);
  assert.equal(match({ match: 92, sees: null }), undefined);
});

test('without two models in agreement, or without a box, only the photo is announced', () => {
  const region = { x: 0.3, y: 0.4, w: 0.4, h: 0.5, box: true, side: 1, manual: true };
  for (const extra of [
    { region },
    { region, sees: 'dragon' },
    { region: { ...region, box: false }, sees: 'fire' },
    { sees: 'fire' },
  ]) {
    const state = callWith({ ...medical });
    assert.deepEqual(addPhoto(state, { ...photo, ...extra }), [UPDATE, LINES.photo]);
    assert.equal(state.photo.sees, undefined);
  }
});

test('only sensible AI boxes are kept, and they never become facts', () => {
  const box = { kind: 'person', x: 0.2, y: 0.3, w: 0.4, h: 0.2 };
  assert.deepEqual(cleanMarks([box, { ...box, kind: 'dragon' }, { ...box, w: 0 }, { ...box, x: 'a' }, null]), [box]);
  assert.deepEqual(cleanMarks('nonsense'), []);
  assert.equal(cleanMarks([box, box, box, box]).length, 3);
  assert.equal(cleanMarks([{ ...box, x: 0.8 }])[0].w.toFixed(2), '0.20'); // cut at the edge of the photo
  const state = callWith({ ...medical });
  addPhoto(state, { ...photo, marks: [box] });
  assert.deepEqual(state.photo.marks, [box]);
  assert.deepEqual(state.facts, medical);
});

test('what the AI sees becomes a question, never a fact', () => {
  const state = callWith({ ...medical }, 'ringing');
  askAboutPhoto(state, ['injured', 'bleeding', 'made_up', 'trapped']);
  assert.deepEqual(state.facts, medical); // nothing is known until it is tapped
  assert.equal(state.pending, 'injured'); // bleeding is already answered
  tap(state, 'injured', 'yes');
  assert.equal(state.pending, 'trapped');
  assert.deepEqual(skip(state), []); // the operator did not ask, so is not told
  assert.equal(state.pending, null);

  // Once the operator is on the line, it is for them to ask.
  const active = callWith({ ...medical });
  askAboutPhoto(active, ['injured', 'bleeding']);
  assert.equal(active.pending, null);
  assert.deepEqual(
    suggestions(active).map(({ slot }) => slot),
    ['injured'],
  );
});

test('a photo question never replaces the one on screen or one the user skipped', () => {
  const state = Object.assign(callWith({ ...medical }, 'ringing'), {
    asks: ['floor'],
    pending: 'floor',
    skipped: ['trapped'],
  });
  askAboutPhoto(state, ['trapped', 'injured']);
  assert.equal(state.pending, 'floor');
  tap(state, 'floor', '2');
  assert.equal(state.pending, 'injured');
});
