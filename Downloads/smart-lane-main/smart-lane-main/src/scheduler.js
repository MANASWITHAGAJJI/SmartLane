// Decides which lane gets the next green signal.
//
// Picking only the lane with the most vehicles lets one busy lane win forever.
// These rules are applied in order instead:
//   1. A lane with a newly detected ambulance goes first. If it already had a
//      green within the last two turns, overdue lanes (rule 2) go before it.
//   2. A lane that has missed MAX_MISSED_TURNS turns goes next.
//   3. Otherwise the highest (vehicles + bonus for each missed turn) wins.
// Except for a new ambulance, a lane never gets two greens in a row while
// vehicles are waiting in another lane.

export const LANES = ['north', 'south', 'east', 'west'];
export const MAX_MISSED_TURNS = 3;
export const BONUS_PER_MISSED_TURN = 10;

const MIN_GREEN = 15;
const MAX_GREEN = 60;
const SECONDS_PER_CAR = 1.5;
export const YELLOW_TIME = 3;

// Road space and time each vehicle type needs, compared to one car
const CAR_UNITS = { cars: 1, bikes: 0.5, autos: 1, buses: 2.5, trucks: 2.5 };

export const initialHistory = {
  lastLane: null,
  missedTurns: { north: 0, south: 0, east: 0, west: 0 },
  // The analysis result each lane was last released with. An ambulance in that
  // same result has already been let through and must not get priority again.
  servedResults: {}
};

export const hasPendingAmbulance = (results, history, lane) =>
  results[lane].ambulances > 0 && history.servedResults[lane] !== results[lane];

const hasTraffic = (results, lane) =>
  results[lane].vehicles > 0 || results[lane].ambulances > 0;

const score = (results, history, lane) =>
  results[lane].vehicles + history.missedTurns[lane] * BONUS_PER_MISSED_TURN;

const wasJustServed = (history, lane) =>
  history.servedResults[lane] !== undefined && history.missedTurns[lane] <= 1;

// True when the current green should end early for an ambulance in another lane
export const shouldInterrupt = (results, history, activeLane) =>
  results[activeLane].ambulances === 0 &&
  LANES.some(lane =>
    lane !== activeLane &&
    hasPendingAmbulance(results, history, lane) &&
    !wasJustServed(history, lane));

export function pickNextLane(results, history) {
  const waiting = LANES.filter(lane => hasTraffic(results, lane));
  if (waiting.length === 0) return null;

  const { missedTurns, lastLane } = history;
  const byScore = (a, b) => score(results, history, b) - score(results, history, a);
  const byMissedTurns = (a, b) => missedTurns[b] - missedTurns[a] || byScore(a, b);

  const others = waiting.filter(lane => lane !== lastLane);
  const overdue = others.filter(lane => missedTurns[lane] >= MAX_MISSED_TURNS);

  // An ambulance that stays in view must not block the other lanes forever
  const emergencies = waiting.filter(lane =>
    hasPendingAmbulance(results, history, lane) &&
    !(overdue.length > 0 && wasJustServed(history, lane)));
  if (emergencies.length > 0) return emergencies.sort(byMissedTurns)[0];

  if (others.length === 0) return lastLane;
  if (overdue.length > 0) return overdue.sort(byMissedTurns)[0];

  return others.sort(byScore)[0];
}

export function greenTime(results, history, lane) {
  if (hasPendingAmbulance(results, history, lane)) return MAX_GREEN;
  const { breakdown, ambulances } = results[lane];
  const carUnits = Object.keys(CAR_UNITS)
    .reduce((sum, type) => sum + breakdown[type] * CAR_UNITS[type], ambulances);
  const needed = Math.ceil(carUnits * SECONDS_PER_CAR);
  return Math.min(MAX_GREEN, Math.max(MIN_GREEN, needed));
}

// Returns the new history after `lane` is given a green signal.
export function recordRelease(results, history, lane) {
  const missedTurns = {};
  LANES.forEach(l => {
    missedTurns[l] = l === lane || !hasTraffic(results, l) ? 0 : history.missedTurns[l] + 1;
  });
  return {
    lastLane: lane,
    missedTurns,
    servedResults: { ...history.servedResults, [lane]: results[lane] }
  };
}
