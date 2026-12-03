// Car-vs-car collision (soft push-apart, contact allowed) and the one source
// of truth for laps and positions: every car's arc-length progress P = lap x L + s.
import { LENGTH } from './track.js';
import { COLLIDE_OFFSET, COLLIDE_R, LAPS } from './config.js';

function circles(car) {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  return [
    { x: car.x + fx * COLLIDE_OFFSET, y: car.y + fy * COLLIDE_OFFSET },
    { x: car.x - fx * COLLIDE_OFFSET, y: car.y - fy * COLLIDE_OFFSET },
  ];
}

/**
 * Soft collision: when two cars' circles overlap, push both apart along the
 * centre line, half the overlap each, and bleed a little speed. Close racing,
 * nudges and bumps are allowed; two cars can never sit on the same spot.
 * Returns the number of overlapping pairs this step (for tests).
 */
export function resolveCollisions(cars) {
  let overlaps = 0;
  const cs = cars.map(circles);
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      for (let u = 0; u < 2; u += 1) {
        for (let v = 0; v < 2; v += 1) {
          const ca = cs[i][u];
          const cb = cs[j][v];
          const dx = cb.x - ca.x;
          const dy = cb.y - ca.y;
          const d2 = dx * dx + dy * dy;
          const min = COLLIDE_R * 2;
          if (d2 >= min * min || d2 < 0.0001) continue;
          overlaps += 1;
          const d = Math.sqrt(d2);
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          // Bleed a little speed along the impact normal.
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            const imp = -rel * 0.12;
            a.vx -= nx * imp;
            a.vy -= ny * imp;
            b.vx += nx * imp;
            b.vy += ny * imp;
          }
        }
      }
    }
  }
  return overlaps;
}

/** Update lap / progress / finish for one car after its step. */
export function updateProgress(car, raceTime) {
  // Lap rises only on a real wrap past the finish line.
  if (car.prevS > LENGTH * 0.9 && car.s < LENGTH * 0.1) {
    car.lap += 1;
  }
  car.progress = (car.lap - 1) * LENGTH + car.s;
  if (!car.finished && car.lap > LAPS) {
    car.finished = true;
    car.finishTime = raceTime;
    car.progress = LAPS * LENGTH;
  }
}

/**
 * Rank the field: finished cars first by finish time, the rest by progress.
 * Returns an array of cars in position order; also writes car.position.
 */
export function rankCars(cars) {
  const order = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  for (let i = 0; i < order.length; i += 1) order[i].position = i + 1;
  return order;
}
