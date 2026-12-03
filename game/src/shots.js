// The four screenshot scenes. Each one plays the real rules forward from a
// fresh world for a fixed number of steps, steered by the same autopilot that
// drives the AI, so the frame is what a real race looks like and the same
// seed always gives the same frame. No staging, no compositing.
import { STEP } from './config.js';
import { HAIRPIN_S, LENGTH } from './track.js';
import { autopilotInput } from './ai.js';
import { SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_RESULTS } from './hud.js';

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
    return {
      screen: SCREEN_COUNTDOWN, camMode: 'overview',
      info: `cover: grid set, countdown 3, player ${player.position}/6, speed 0`,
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
          if (!best || score > best.score) best = { step: steps, score, ahead, behind };
        }
      }
      return { steps, best };
    }
    const first = runPass(CAP_CORNER);
    const targetStep = first.best ? first.best.step : first.steps;
    runPass(targetStep);
    const p = world.playerCar();
    return {
      screen: SCREEN_RACE, camMode: 'follow',
      info: `corner: steps=${targetStep} lap=${p.lap} pos=${p.position}/6 speed=${Math.round(p.speed)} s=${Math.round(p.s)} hairpin=${Math.round(HAIRPIN_S)} gaps=${first.best ? `ahead ${Math.round(first.best.ahead)} behind ${Math.round(first.best.behind)}` : 'n/a'}`,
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
          events.push({ step: steps, lap: p.lap, from: lastPos, to: p.position, speed: Math.round(p.speed), near });
        }
        lastPos = p.position;
      }
      return { steps, events };
    }
    const first = runPass(CAP_ACTION);
    let best = null;
    for (const e of first.events) {
      if (!e.near) continue;
      if (!best || e.speed > best.speed || (e.speed === best.speed && e.to < best.to)) best = e;
    }
    const targetStep = best ? best.step : first.steps;
    runPass(targetStep);
    const p = world.playerCar();
    return {
      screen: SCREEN_RACE, camMode: 'follow',
      info: `action: best pass step=${targetStep} ${best ? `${best.from}->${best.to}` : 'none'} lap=${p.lap} pos=${p.position}/6 speed=${Math.round(p.speed)}`,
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
  const times = world.state.results
    ? world.state.results.map((r) => `${r.position}.${r.name} ${r.time.toFixed(2)}`).join(' ')
    : 'unfinished';
  return {
    screen: SCREEN_RESULTS, camMode: 'follow',
    info: `finish: steps=${steps} player pos=${p.position}/6 time=${p.finishTime.toFixed(2)} | ${times}`,
  };
}

export { LENGTH };
