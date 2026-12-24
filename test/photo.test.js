// The photo from the user's camera: who may take one, and what it may change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINES, UPDATE, addPhoto, cleanMarks, askAboutPhoto, intro, mayPhotograph, skip, tap } from '../agent/index.js';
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
  const state = callWith({ ...medical });
  askAboutPhoto(state, ['injured', 'bleeding', 'made_up', 'trapped']);
  assert.deepEqual(state.facts, medical); // nothing is known until it is tapped
  assert.equal(state.pending, 'injured'); // bleeding is already answered
  assert.deepEqual(tap(state, 'injured', 'yes').say.length, 2);
  assert.equal(state.pending, 'trapped');
  assert.deepEqual(skip(state), []); // the operator did not ask, so is not told
  assert.equal(state.pending, null);
});

test('a photo question never replaces the one on screen or one the user skipped', () => {
  const state = Object.assign(callWith({ ...medical }), { asks: ['floor'], pending: 'floor', skipped: ['trapped'] });
  askAboutPhoto(state, ['trapped', 'injured']);
  assert.equal(state.pending, 'floor');
  tap(state, 'floor', '2');
  assert.equal(state.pending, 'injured');
});
