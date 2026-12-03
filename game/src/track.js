// The Volcanic Circuit: one closed asymmetric track, sampled from a closed
// Catmull-Rom spline through 19 control points. Travel order: long top straight
// (start/finish) -> fast right-hander -> S-curves -> Kawah Hairpin (180 deg left)
// -> chicane -> Palm Sweeper back to the straight. Nine corners in all.
//
// Everything downstream reads this module: the centreline points, cumulative
// length, curvature per sample (for AI braking), and projection of any car
// onto the centreline (arc-length s, the one source of truth for laps/ranking).
import { TRACK_HALF, WORLD } from './config.js';

export const WORLD_W = WORLD.width;
export const WORLD_H = WORLD.height;

/** Control points in travel order. y grows downwards; the loop runs clockwise. */
export const CONTROL = [
  [300, 150], [650, 150], [1000, 150], [1350, 150], [1620, 160],
  [1760, 260], [1800, 420], [1680, 550], [1540, 650], [1660, 790],
  [1560, 880], [1420, 920], [1290, 905], [1280, 990], [1150, 1012],
  [1020, 990], [1010, 905], [860, 865], [720, 905],
  [560, 800], [420, 640], [300, 420], [255, 260],
];
const PER_SEG = 40;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) + (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function buildPoints() {
  const n = CONTROL.length;
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < PER_SEG; k += 1) {
      const t = k / PER_SEG;
      pts.push({ x: catmull(p0[0], p1[0], p2[0], p3[0], t), y: catmull(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }
  return pts;
}

export const POINTS = buildPoints();
export const N = POINTS.length;

/** Cumulative arc length at each sample; LENGTH is the lap length. */
export const CUM = new Float64Array(N + 1);
for (let i = 0; i < N; i += 1) {
  const a = POINTS[i];
  const b = POINTS[(i + 1) % N];
  CUM[i + 1] = CUM[i] + Math.hypot(b.x - a.x, b.y - a.y);
}
export const LENGTH = CUM[N];

/** Signed curvature per sample (1/px), from the turn of successive segments. */
export const CURV = new Float64Array(N);
for (let i = 0; i < N; i += 1) {
  const p = POINTS[(i - 1 + N) % N];
  const q = POINTS[i];
  const r = POINTS[(i + 1) % N];
  const dx1 = q.x - p.x;
  const dy1 = q.y - p.y;
  const dx2 = r.x - q.x;
  const dy2 = r.y - q.y;
  const cross = dx1 * dy2 - dy1 * dx2;
  const len1 = Math.hypot(dx1, dy1) || 1;
  const len2 = Math.hypot(dx2, dy2) || 1;
  CURV[i] = cross / (len1 * len2 * ((len1 + len2) / 2));
}

/** Fastest speed (px/s) the AI should carry at each sample: sqrt(a_lat / |k|). */
const LAT_ACCEL = 34;
export const MAX_SPEED = new Float64Array(N);
for (let i = 0; i < N; i += 1) {
  const k = Math.abs(CURV[i]);
  MAX_SPEED[i] = Math.min(230, Math.max(55, Math.sqrt(LAT_ACCEL / Math.max(k, 0.0004))));
}

function wrapS(s) {
  let v = s % LENGTH;
  if (v < 0) v += LENGTH;
  return v;
}

/** Index of the sample at arc length s (binary search on CUM). */
export function indexAt(s) {
  const target = wrapS(s);
  let lo = 0;
  let hi = N;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (CUM[mid + 1] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo % N;
}

/** Point on the centreline at arc length s, with tangent angle. */
export function pointAt(s) {
  const i = indexAt(s);
  const j = (i + 1) % N;
  const segLen = CUM[i + 1] - CUM[i] || 1;
  const t = Math.min(1, Math.max(0, (wrapS(s) - CUM[i]) / segLen));
  const a = POINTS[i];
  const b = POINTS[j];
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
    index: i,
  };
}

/** Signed curvature at arc length s. */
export function curvatureAt(s) {
  return CURV[indexAt(s)];
}

/** AI target speed at arc length s: the slowest the next 120 px demands. */
export function targetSpeedAt(s) {
  let v = Infinity;
  for (let d = 0; d <= 120; d += 30) {
    const m = MAX_SPEED[indexAt(s + d)];
    if (m < v) v = m;
  }
  return v;
}

/**
 * Project a point onto the centreline near a hint index. Returns arc length s,
 * lateral distance (signed: left of travel is positive in screen coords) and
 * the nearest sample index. A windowed search keeps it O(1) per car per step.
 */
export function nearestS(x, y, hint) {
  const W = 48;
  let best = Infinity;
  let bestI = hint;
  for (let k = -W; k <= W; k += 1) {
    const i = (hint + k + N * 4) % N;
    const dx = POINTS[i].x - x;
    const dy = POINTS[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      bestI = i;
    }
  }
  // Refine: project onto the segment after the best sample.
  const a = POINTS[bestI];
  const b = POINTS[(bestI + 1) % N];
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby || 1;
  let t = ((x - a.x) * abx + (y - a.y) * aby) / len2;
  t = Math.min(1, Math.max(0, t));
  const px = a.x + abx * t;
  const py = a.y + aby * t;
  const dist = Math.hypot(x - px, y - py);
  const ang = Math.atan2(aby, abx);
  // Signed lateral: cross of tangent with (point - centreline), y-down coords.
  const side = Math.sign((x - px) * Math.sin(ang) - (y - py) * Math.cos(ang)) || 1;
  return { s: wrapS(CUM[bestI] + t * Math.sqrt(len2)), dist, lateral: side * dist, index: bestI };
}

/** Start/finish line sits on the top straight, at arc length 0 (control point 0). */
export const START = pointAt(0);

/** Arc length of the hairpin apex (the lowest point of the track). */
export const HAIRPIN_S = (() => {
  let bi = 0;
  for (let i = 0; i < N; i += 1) if (POINTS[i].y > POINTS[bi].y) bi = i;
  return CUM[bi];
})();

/** Curb segments: runs where |curvature| is a real corner. Each run lists the
 *  sample range, the side the curb sits on (outer edge) and its colour phase. */
export const CURBS = (() => {
  const runs = [];
  const TH = 0.0022;
  let i = 0;
  while (i < N) {
    if (Math.abs(CURV[i]) < TH) { i += 1; continue; }
    const start = i;
    let sign = Math.sign(CURV[i]);
    while (i < N && Math.abs(CURV[i]) >= TH && Math.sign(CURV[i]) === sign) i += 1;
    const end = i - 1;
    if (end - start >= 6) runs.push({ start, end, sign });
  }
  return runs;
})();

/** Minimum distance from a point to the centreline (brute force, for decor placement). */
export function minDistToTrack(x, y) {
  let best = Infinity;
  for (let i = 0; i < N; i += 1) {
    const dx = POINTS[i].x - x;
    const dy = POINTS[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Minimum distance from an axis-aligned rect to the centreline. */
export function rectClearance(x, y, w, h) {
  let best = Infinity;
  const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];
  for (const [cx, cy] of corners) {
    const d = minDistToTrack(cx, cy);
    if (d < best) best = d;
  }
  // Also sample the rect edges, so a track bulge through the middle is caught.
  const steps = 8;
  for (let k = 1; k < steps; k += 1) {
    const f = k / steps;
    const pts = [
      [x + w * f, y], [x + w * f, y + h],
      [x, y + h * f], [x + w, y + h * f],
    ];
    for (const [px, py] of pts) {
      const d = minDistToTrack(px, py);
      if (d < best) best = d;
    }
  }
  return best;
}

export { TRACK_HALF };
