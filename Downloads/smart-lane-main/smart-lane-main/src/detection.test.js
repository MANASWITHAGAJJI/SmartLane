import test from 'node:test';
import assert from 'node:assert/strict';
import { countVehicles, decode } from './detection.js';

const image = { w: 1000, h: 1000 };
const logit = p => Math.log(p / (1 - p));

// Builds model output with one query per item: { scores: { classId: p }, box }
const output = items => {
  const logits = new Float32Array(items.length * 366).fill(-10);
  items.forEach((it, q) => Object.entries(it.scores).forEach(([id, p]) => {
    logits[q * 366 + Number(id)] = logit(p);
  }));
  return { logits, boxes: new Float32Array(items.flatMap(it => it.box)), numQueries: items.length };
};
const types = items => {
  const o = output(items);
  return decode(o.logits, o.boxes, o.numQueries, { x: 0, y: 0, ...image }, image).map(d => d.type);
};
const box = [0.5, 0.5, 0.2, 0.2];

test('ambulances and autos win over look-alike classes', () => {
  assert.deepEqual(types([{ scores: { 50: 0.7, 249: 0.45 }, box }]), ['ambulances']);
  assert.deepEqual(types([{ scores: { 59: 0.9, 184: 0.5 }, box }]), ['autos']);
  assert.deepEqual(types([{ scores: { 50: 0.7, 249: 0.14 }, box }]), ['cars']);
});

test('weak detections and other objects are ignored', () => {
  assert.deepEqual(types([{ scores: { 6: 0.2 }, box }, { scores: { 0: 0.9 }, box }]), []);
});

test('the same vehicle seen in several close-ups is counted once', async () => {
  // A car at pixels 450-550, which lies in the overlap of all 2x2 close-ups
  const result = await countVehicles(image, async t => output([{
    scores: { 6: 0.9 }, box: [(500 - t.x) / t.w, (500 - t.y) / t.h, 100 / t.w, 100 / t.h]
  }]));
  assert.equal(result.vehicles, 1);
  assert.equal(result.breakdown.cars, 1);
});
