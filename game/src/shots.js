// The four screenshot scenes. Each one plays the real rules forward from a
// fresh world for a fixed number of steps, steered by the same autopilot that
// drives the AI, so the frame is what a real race looks like and the same
// seed always gives the same frame. No staging, no compositing.
import { STEP } from './config.js';
import { HAIRPIN_S, LENGTH } from './track.js';
import { autopilotInput } from './ai.js';
import { SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_RESULTS } from './hud.js';
import { createCamera, DECOR, updateCamera } from './render.js';

const VIEW_W = 1280;
const VIEW_H = 480;
// The minimap panel in screen space (same numbers as hud.js drawMinimap).
export const MINIMAP_RECT = { x: VIEW_W - 180 - 16, y: VIEW_H - 120 - 16, w: 180, h: 120 };

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? Math.round(w * h) : 0;
}

function worldRectToScreen(r, cam) {
  return {
    x: (r.x - cam.x) * cam.zoom + VIEW_W / 2,
    y: (r.y - cam.y) * cam.zoom + VIEW_H / 2,
    w: r.w * cam.zoom,
    h: r.h * cam.zoom,
  };
}

/**
 * Reproduce exactly the camera main.js runShot leaves on screen: a fresh
 * camera, 90 smoothing steps, then one final update. Deterministic, so the
 * numbers measured here are the numbers the screenshot shows.
 */
function snappedCamera(player, mode = 'follow') {
  const cam = createCamera();
  cam.mode = mode;
  for (let i = 0; i < 90; i += 1) updateCamera(cam, player, 1 / 60, VIEW_W, VIEW_H);
  updateCamera(cam, player, 1 / 60, VIEW_W, VIEW_H);
  return cam;
}

/**
 * Measure, in screen space, whether the minimap panel covers any part of
 * the stadium or the city at the current frame. Returns
 * { clear, overlaps: [{ name, area, rect }] }.
 */
export function minimapReport(player, mode = 'follow') {
  const cam = snappedCamera(player, mode);
  const overlaps = [];
  for (const name of ['stadium', 'city']) {
    const rect = worldRectToScreen(DECOR[name], cam);
    if (rectsOverlap(MINIMAP_RECT, rect)) {
      overlaps.push({ name, area: overlapArea(MINIMAP_RECT, rect), rect: {
        x: Math.round(rect.x), y: Math.round(rect.y),
        w: Math.round(rect.w), h: Math.round(rect.h),
      } });
    }
  }
  return { clear: overlaps.length === 0, overlaps, cam: { x: Math.round(cam.x), y: Math.round(cam.y), zoom: +cam.zoom.toFixed(3) } };
}

function minimapSummary(report) {
  return report.clear
    ? 'minimap: clear (0 px2 overlap vs stadium/city)'
    : `minimap: OVERLAP ${report.overlaps.map((o) => `${o.name} ${o.area}px2`).join(', ')}`;
}

const CAP_CORNER = 60 * 200;
const CAP_ACTION = 60 * 260;
const CAP_FINISH = 60 * 320;

/** Run the world forward with the autopilot driving every car, one step. */
function autoStep(world) {
  const cars = world.state.cars;
  const player = world.playerCar();
  const input = autopilotInput(player, cars, world.state.raceTime, STEP);
  world.step(STEP, input);
}

function skipCountdown(world) {
  world.state.phase = 'racing';
  world.state.countdownT = 0;
  world.state.raceTime = 0;
}

/**
 * Stage the named scene on `world` and return what to draw and how:
 * { screen, camMode, info } where info is a short human-readable summary.
 */
export function stageShot(name, world) {
  if (name === 'cover') {
    world.reset('KOMODO');
    world.startRace();
    world.state.countdownT = 3.0; // shows "3" with the grid set
    const player = world.playerCar();
    const mm = minimapReport(player, 'overview');
    return {
      screen: SCREEN_COUNTDOWN, camMode: 'overview',
      info: `cover: grid set, countdown 3, player ${player.position}/6, speed 0 | ${minimapSummary(mm)}`,
    };
  }

  if (name === 'corner') {
    world.reset('KOMODO');
    world.startRace();
    skipCountdown(world);
    // Two passes. Pass 1 scans lap 2's hairpin for the moment with the most
    // clear air around the player (physical pixels, not arc length: in the
    // U-turn, cars 50 px apart in progress can be nose-to-tail). Pass 2
    // re-runs the identical race to that step and renders it.
    function runPass(limitSteps) {
      world.reset('KOMODO');
      world.startRace();
      skipCountdown(world);
      let steps = 0;
      let best = null;
      let bestClear = null;
      while (steps < limitSteps && world.state.phase !== 'finished') {
        autoStep(world);
        steps += 1;
        const p = world.playerCar();
        const ds = Math.abs(p.s - HAIRPIN_S);
        if (p.lap === 2 && ds < 130 && p.speed < 110) {
          let ahead = Infinity;
          let behind = Infinity;
          for (const c of world.state.cars) {
            if (c === p) continue;
            const d = Math.hypot(c.x - p.x, c.y - p.y);
            const prog = c.progress - p.progress;
            if (prog > 0 && d < ahead) ahead = d;
            if (prog < 0 && d < behind) behind = d;
          }
          const score = Math.min(ahead, behind);
          const cand = { step: steps, score, ahead, behind };
          if (!best || score > best.score) best = cand;
          // Shot-selection rule: the minimap must not cover the stadium or
          // the city in the chosen frame (screen space, measured from the
          // snapped follow camera, not guessed). Prefer the clearest frame;
          // fall back to the best-scoring frame only if no clear frame exists.
          const mm = minimapReport(p);
          if (mm.clear && (!bestClear || score > bestClear.score)) {
            bestClear = { ...cand, minimap: mm };
          }
        }
      }
      return { steps, best, bestClear };
    }
    const first = runPass(CAP_CORNER);
    const picked = first.bestClear ?? first.best;
    const targetStep = picked ? picked.step : first.steps;
    runPass(targetStep);
    const p = world.playerCar();
    const mm = minimapReport(p);
    return {
      screen: SCREEN_RACE, camMode: 'follow',
      info: `corner: steps=${targetStep} lap=${p.lap} pos=${p.position}/6 speed=${Math.round(p.speed)} s=${Math.round(p.s)} hairpin=${Math.round(HAIRPIN_S)} gaps=${picked ? `ahead ${Math.round(picked.ahead)} behind ${Math.round(picked.behind)}` : 'n/a'} clearPick=${first.bestClear ? 'yes' : 'NO-CLEAR-FRAME'} | ${minimapSummary(mm)}`,
    };
  }

  if (name === 'action') {
    // Two passes, both real races. Pass 1 finds the best genuine overtake:
    // the fastest moment the player's position improves. (On this track the
    // field spreads on the straights and compresses in the corners, so the
    // real passes happen at corner exits, not at 184 km/h mid-straight.)
    // Pass 2 re-runs the identical race to that step and renders it.
    const BOOST = 1.25;
    function runPass(limitSteps) {
      world.reset('KOMODO');
      world.startRace();
      skipCountdown(world);
      let steps = 0;
      let lastPos = 6;
      const events = [];
      while (steps < limitSteps && world.state.phase !== 'finished') {
        const cars = world.state.cars;
        const player = world.playerCar();
        const input = autopilotInput(player, cars, world.state.raceTime, STEP, BOOST);
        world.step(STEP, input);
        steps += 1;
        const p = world.playerCar();
        if (p.position < lastPos) {
          const near = world.state.cars.some((c) => c !== p && Math.abs(c.progress - p.progress) < 90);
          // Shot-selection rule: the minimap must not cover the stadium or
          // the city in the chosen frame (screen space, measured from the
          // snapped follow camera, not guessed).
          events.push({ step: steps, lap: p.lap, from: lastPos, to: p.position, speed: Math.round(p.speed), near, minimapClear: minimapReport(p).clear });
        }
        lastPos = p.position;
      }
      return { steps, events };
    }
    const first = runPass(CAP_ACTION);
    let best = null;
    let bestClear = null;
    for (const e of first.events) {
      if (!e.near) continue;
      if (!best || e.speed > best.speed || (e.speed === best.speed && e.to < best.to)) best = e;
      if (e.minimapClear && (!bestClear || e.speed > bestClear.speed || (e.speed === bestClear.speed && e.to < bestClear.to))) bestClear = e;
    }
    const picked = bestClear ?? best;
    const targetStep = picked ? picked.step : first.steps;
    runPass(targetStep);
    const p = world.playerCar();
    const mm = minimapReport(p);
    return {
      screen: SCREEN_RACE, camMode: 'follow',
      info: `action: best pass step=${targetStep} ${picked ? `${picked.from}->${picked.to}` : 'none'} lap=${p.lap} pos=${p.position}/6 speed=${Math.round(p.speed)} clearPick=${bestClear ? 'yes' : 'NO-CLEAR-FRAME'} | ${minimapSummary(mm)}`,
    };
  }

  // finish (default): run the whole race until every car has finished.
  world.reset('KOMODO');
  world.startRace();
  skipCountdown(world);
  let steps = 0;
  while (steps < CAP_FINISH && world.state.phase !== 'finished') {
    autoStep(world);
    steps += 1;
  }
  const p = world.playerCar();
  const mm = minimapReport(p);
  const times = world.state.results
    ? world.state.results.map((r) => `${r.position}.${r.name} ${r.time.toFixed(2)}`).join(' ')
    : 'unfinished';
  return {
    screen: SCREEN_RESULTS, camMode: 'follow',
    info: `finish: steps=${steps} player pos=${p.position}/6 time=${p.finishTime.toFixed(2)} | ${times} | ${minimapSummary(mm)}`,
  };
}

export { LENGTH };
