// Turns the raw output of the D-FINE detection model into vehicle counts.
// No browser or model code in here, so it can be tested on its own.

export const VEHICLE_TYPES = ['cars', 'bikes', 'buses', 'trucks', 'autos'];

// Objects365 class number -> our vehicle type
const CLASS_TYPES = {
  6: 'cars',        // Car
  35: 'cars',       // SUV
  50: 'cars',       // Van
  127: 'cars',      // Sports Car
  59: 'bikes',      // Motorcycle
  47: 'bikes',      // Bicycle
  56: 'buses',      // Bus
  66: 'trucks',     // Truck
  88: 'trucks',     // Pickup Truck
  110: 'trucks',    // Machinery Vehicle
  189: 'trucks',    // Fire Truck
  200: 'trucks',    // Heavy Truck
  184: 'autos',     // Tricycle
  273: 'autos',     // Rickshaw
  249: 'ambulances' // Ambulance
};

export const MIN_SCORE = 0.3;
// Close-ups of a quiet road can turn signs and shadows into "cars"
export const MIN_CLOSE_UP_SCORE = 0.4;

// The model often scores an ambulance higher as a "van", and an auto-rickshaw
// higher as a "motorcycle". Ordinary vans and motorcycles score very low on
// these classes, so passing the minimum here beats any other class.
const SPECIAL_TYPES = { ambulances: 0.25, autos: 0.3 };

const sigmoid = x => 1 / (1 + Math.exp(-x));

// Reads the detections for one tile. Boxes are returned in full-image pixels.
export function decode(logits, boxes, numQueries, tile, image, minScore = MIN_SCORE) {
  const numClasses = logits.length / numQueries;
  const found = [];
  for (let q = 0; q < numQueries; q++) {
    const scores = {};
    for (const id in CLASS_TYPES) {
      const type = CLASS_TYPES[id];
      const s = sigmoid(logits[q * numClasses + Number(id)]);
      scores[type] = Math.max(scores[type] ?? 0, s);
    }
    const highest = Object.keys(scores).reduce((a, b) => (scores[b] > scores[a] ? b : a));
    const score = scores[highest];
    if (score < minScore) continue;
    const special = Object.keys(SPECIAL_TYPES).find(t => scores[t] >= SPECIAL_TYPES[t]);
    const type = special ?? highest;

    const [cx, cy, w, h] = boxes.slice(q * 4, q * 4 + 4);
    const box = [
      tile.x + (cx - w / 2) * tile.w,
      tile.y + (cy - h / 2) * tile.h,
      tile.x + (cx + w / 2) * tile.w,
      tile.y + (cy + h / 2) * tile.h
    ];
    // A vehicle cut in half by the edge of a tile is seen whole elsewhere
    const m = 4;
    const cut =
      (tile.x > 0 && box[0] < tile.x + m) ||
      (tile.y > 0 && box[1] < tile.y + m) ||
      (tile.x + tile.w < image.w && box[2] > tile.x + tile.w - m) ||
      (tile.y + tile.h < image.h && box[3] > tile.y + tile.h - m);
    if (!cut) found.push({ type, score, box });
  }
  return found;
}

const area = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);

const isSameVehicle = (a, b) => {
  const overlap = area([
    Math.max(a.box[0], b.box[0]), Math.max(a.box[1], b.box[1]),
    Math.min(a.box[2], b.box[2]), Math.min(a.box[3], b.box[3])
  ]);
  const iou = overlap / (area(a.box) + area(b.box) - overlap);
  if (iou > 0.6) return true;
  return a.type === b.type && overlap / Math.min(area(a.box), area(b.box)) > 0.8;
};

// Overlapping close-ups, n across and n down, so that small and distant
// vehicles are found as well. n = 1 is the whole picture.
export function getTiles({ w, h }, n) {
  if (n === 1) return [{ x: 0, y: 0, w, h }];
  const size = 1.2 / n;
  const tw = Math.round(w * size);
  const th = Math.round(h * size);
  const tiles = [];
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      tiles.push({
        x: Math.round((w - tw) * col / (n - 1)),
        y: Math.round((h - th) * row / (n - 1)),
        w: tw,
        h: th
      });
    }
  }
  return tiles;
}

// Above this many vehicles the lane is crowded and gets a closer look
export const CROWDED = 20;

// Removes vehicles that were found more than once
export function mergeDetections(perTile) {
  const kept = [];
  perTile.forEach(found => {
    [...found].sort((a, b) => b.score - a.score).forEach(d => {
      if (!kept.some(k => isSameVehicle(k, d))) kept.push(d);
    });
  });
  return kept;
}

export function summarize(detections) {
  const count = type => detections.filter(d => d.type === type).length;
  return {
    vehicles: detections.length,
    ambulances: count('ambulances'),
    breakdown: Object.fromEntries(VEHICLE_TYPES.map(t => [t, count(t)])),
    detections
  };
}

// Counts the vehicles in one image. `runTile` runs the model on one tile and
// returns { logits, boxes, numQueries }.
export async function countVehicles(image, runTile) {
  const perTile = [];
  const scan = async (n, minScore) => {
    for (const tile of getTiles(image, n)) {
      const { logits, boxes, numQueries } = await runTile(tile);
      perTile.push(decode(logits, boxes, numQueries, tile, image, minScore));
    }
    return mergeDetections(perTile);
  };
  await scan(1, MIN_SCORE);
  let detections = await scan(2, MIN_CLOSE_UP_SCORE);
  if (detections.length > CROWDED) detections = await scan(3, MIN_SCORE);
  return summarize(detections);
}
