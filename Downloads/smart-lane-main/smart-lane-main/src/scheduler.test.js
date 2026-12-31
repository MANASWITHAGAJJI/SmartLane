import test from 'node:test';
import assert from 'node:assert/strict';
import { LANES, initialHistory, pickNextLane, recordRelease, greenTime, shouldInterrupt } from './scheduler.js';

const make = (counts, ambulances = {}) => Object.fromEntries(
  LANES.map((l, i) => [l, {
    vehicles: counts[i],
    ambulances: ambulances[l] ?? 0,
    breakdown: { cars: counts[i], bikes: 0, buses: 0, trucks: 0, autos: 0 }
  }])
);

const run = (turns, nextResults) => {
  let history = initialHistory;
  const order = [];
  let worstMissed = 0;
  for (let i = 0; i < turns; i++) {
    const results = nextResults(i);
    const lane = pickNextLane(results, history);
    history = recordRelease(results, history, lane);
    order.push(lane);
    worstMissed = Math.max(worstMissed, ...Object.values(history.missedTurns));
  }
  return { order, worstMissed };
};

test('busiest lane goes first', () => {
  assert.equal(pickNextLane(make([10, 50, 20, 5]), initialHistory), 'south');
});

test('a lane that is always busiest cannot starve the others', () => {
  // Fresh analysis every turn, north always far ahead (the reported bug).
  const { order, worstMissed } = run(100, () => make([1000, 5, 5, 5]));
  LANES.forEach(l => assert.ok(order.filter(x => x === l).length >= 15, `${l} starved`));
  order.forEach((l, i) => assert.notEqual(l, order[i + 1]));
  assert.ok(worstMissed <= 5, `missed ${worstMissed}`);
  assert.ok(order.filter(x => x === 'north').length > order.filter(x => x === 'west').length);
});

test('no lane misses more than 5 turns with random traffic', () => {
  const { worstMissed } = run(50000, () =>
    make(LANES.map(() => 1 + Math.floor(Math.random() ** 4 * 500))));
  assert.ok(worstMissed <= 5, `missed ${worstMissed}`);
});

test('ambulance goes first, but only once per analysis', () => {
  const results = make([50, 40, 30, 5], { west: 1 });
  assert.equal(pickNextLane(results, initialHistory), 'west');
  assert.equal(greenTime(results, initialHistory, 'west'), 60);
  const history = recordRelease(results, initialHistory, 'west');
  assert.equal(pickNextLane(results, history), 'north');
  assert.equal(greenTime(results, history, 'west'), 15);
  // A new analysis that finds an ambulance gets priority again.
  assert.equal(pickNextLane(make([50, 40, 30, 5], { west: 1 }), history), 'west');
});

test('empty lanes are skipped', () => {
  const { order } = run(10, () => make([20, 0, 10, 0]));
  assert.deepEqual([...new Set(order)].sort(), ['east', 'north']);
  assert.deepEqual(run(3, () => make([20, 0, 0, 0])).order, ['north', 'north', 'north']);
  assert.equal(pickNextLane(make([0, 0, 0, 0]), initialHistory), null);
});

test('an ambulance that never leaves the picture cannot starve the others', () => {
  const { order, worstMissed } = run(100, () => make([50, 5, 5, 5], { north: 1, south: 1 }));
  LANES.forEach(l => assert.ok(order.filter(x => x === l).length >= 10, `${l} starved: ${order}`));
  assert.ok(worstMissed <= 6, `missed ${worstMissed}`);
});

test('a green is cut short only for a new ambulance in another lane', () => {
  const quiet = make([10, 10, 10, 10]);
  const history = recordRelease(quiet, initialHistory, 'north');
  assert.equal(shouldInterrupt(quiet, history, 'north'), false);
  assert.equal(shouldInterrupt(make([10, 10, 10, 10], { east: 1 }), history, 'north'), true);
  assert.equal(shouldInterrupt(make([10, 10, 10, 10], { north: 1, east: 1 }), history, 'north'), false);
});

test('green time depends on vehicle type', () => {
  const results = make([0, 0, 0, 0]);
  results.north = { vehicles: 20, ambulances: 0, breakdown: { cars: 0, bikes: 20, buses: 0, trucks: 0, autos: 0 } };
  results.south = { vehicles: 12, ambulances: 0, breakdown: { cars: 0, bikes: 0, buses: 12, trucks: 0, autos: 0 } };
  assert.equal(greenTime(results, initialHistory, 'north'), 15);
  assert.equal(greenTime(results, initialHistory, 'south'), 45);
});
