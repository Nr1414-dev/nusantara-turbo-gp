// The race itself: menu -> countdown -> racing -> finished, the six cars on
// the grid, skid marks and dust, lap/position bookkeeping. No drawing here and
// no browser in it, so the same module runs in Node tests and in the game.
import { AI_DRIVERS, CAR_COUNT, CAR_TYPES, LAPS, SKID_FADE, SKID_MAX, SKID_SLIP, SKID_SPEED, STEP } from './config.js';
import { createRandom } from './random.js';
import { LENGTH, pointAt } from './track.js';
import { createCar, stepCar } from './car.js';
import { aiInput, autopilotInput, createAI } from './ai.js';
import { rankCars, resolveCollisions, updateProgress } from './physics.js';

export const EVENT_NONE = 0;
export const EVENT_PLAYER_LAP = 1;
export const EVENT_PLAYER_FINISH = 2;
export const EVENT_ALL_DONE = 4;

const COUNTDOWN_LEN = 3.6;
const RACE_TIMEOUT = 300;

function gridSlot(index, lateral) {
  // Two columns, rows 70 px apart. Row 0 is the FRONT row: furthest along
  // the track (largest s), so the pole car really starts in front. The
  // lateral offset is the driver's own racing line, so nobody swerves
  // across another car in the first seconds of the race.
  const row = Math.floor(index / 2);
  const col = index % 2 === 0 ? -1 : 1;
  return { s: 40 + (2 - row) * 70, lateral: lateral ?? col * 18 };
}

export function createWorld(seed, playerTypeKey) {
  const random = createRandom(seed);
  const state = {
    seed,
    phase: 'menu',
    playerTypeKey: playerTypeKey || 'KOMODO',
    cars: [],
    ais: [],
    raceTime: 0,
    countdownT: 0,
    results: null,
    skidMarks: [],
    particles: [],
    overlapSteps: 0,
    positionChanges: 0,
    lastPlayerPos: 0,
    leaderProgress: 0,
    playerFinishedAt: 0,
  };

  function buildCars() {
    const playerType = CAR_TYPES[state.playerTypeKey];
    const grid = [AI_DRIVERS[0], AI_DRIVERS[1], AI_DRIVERS[2], AI_DRIVERS[3], null, AI_DRIVERS[4]];
    const cars = [];
    const ais = [];
    for (let i = 0; i < CAR_COUNT; i += 1) {
      // The grid column decides the SIDE (never two cars on one slot); the
      // driver's offset decides how far out on that side they sit.
      const col = i % 2 === 0 ? -1 : 1;
      const lat = grid[i] === null
        ? col * 18
        : col * Math.max(12, Math.min(30, Math.abs(grid[i].offset)));
      const slot = gridSlot(i, lat);
      const p = pointAt(slot.s);
      // Heading: the direction the track is going TOWARD (250 px ahead),
      // not the local tangent. The local tangent at the grid still carries
      // the sweeper's entry angle (-14 deg at the line, -5 deg at s=40),
      // so a car starting on it drives off the north edge in ~3 s with no
      // steering input. 250 px ahead the top straight is flat (about 0 deg),
      // so the car starts pointing down the straight it is actually on.
      const ahead = pointAt(Math.min(slot.s + 250, LENGTH - 1));
      const heading = ahead.angle;
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      const x = p.x + nx * slot.lateral;
      const y = p.y + ny * slot.lateral;
      if (grid[i] === null) {
        cars.push(createCar({
          id: i, name: 'KAMU', type: playerType, color: playerType.color,
          number: 1, isPlayer: true, x, y, heading,
        }));
        ais.push(null);
      } else {
        const d = grid[i];
        cars.push(createCar({
          id: i, name: d.name, type: CAR_TYPES[d.type], color: d.color,
          number: i + 2, isPlayer: false, x, y, heading,
        }));
        ais.push(createAI(d));
      }
    }
    // Seed the arc-length hints so the first projection is exact.
    for (const car of cars) {
      car.s = 0;
      car.prevS = 0;
      car.progress = 0;
      car.lap = 1;
    }
    state.cars = cars;
    state.ais = ais;
  }

  function reset(playerTypeKey) {
    if (playerTypeKey) state.playerTypeKey = playerTypeKey;
    state.phase = 'menu';
    state.raceTime = 0;
    state.countdownT = 0;
    state.results = null;
    state.skidMarks = [];
    state.particles = [];
    state.overlapSteps = 0;
    state.positionChanges = 0;
    state.lastPlayerPos = 5;
    state.leaderProgress = 0;
    state.playerFinishedAt = 0;
    buildCars();
    // Place every car exactly on its grid slot (progress from s, not from 0).
    for (const car of state.cars) {
      const slot = gridSlot(car.id);
      car.s = slot.s;
      car.prevS = slot.s;
      car.progress = slot.s;
    }
    rankCars(state.cars);
    state.lastPlayerPos = state.cars.find((c) => c.isPlayer).position;
  }

  function startRace() {
    if (state.phase !== 'menu') return;
    state.phase = 'countdown';
    state.countdownT = COUNTDOWN_LEN;
  }

  function playerCar() {
    return state.cars.find((c) => c.isPlayer);
  }

  function addSkid(car) {
    if (car.slipSpeed < SKID_SLIP || car.speed < SKID_SPEED) return;
    const fx = Math.cos(car.heading);
    const fy = Math.sin(car.heading);
    const rx = -fy;
    const ry = fx;
    const bx = car.x - fx * 10;
    const by = car.y - fy * 10;
    for (const side of [-1, 1]) {
      const wx = bx + rx * side * 8;
      const wy = by + ry * side * 8;
      const px = wx - car.vx * STEP * 2;
      const py = wy - car.vy * STEP * 2;
      state.skidMarks.push({ x1: px, y1: py, x2: wx, y2: wy, life: 1 });
    }
    if (state.skidMarks.length > SKID_MAX) {
      state.skidMarks.splice(0, state.skidMarks.length - SKID_MAX);
    }
    // A puff of tyre smoke while drifting.
    if (random() < 0.5) {
      state.particles.push({
        x: bx, y: by,
        vx: (random() - 0.5) * 24, vy: (random() - 0.5) * 24,
        life: 0.7, max: 0.7, size: 5 + random() * 5, color: '200,200,200',
      });
    }
  }

  function addDust(car) {
    if (!car.offTrack || car.speed < 30) return;
    if (random() < 0.4) {
      state.particles.push({
        x: car.x + (random() - 0.5) * 20, y: car.y + (random() - 0.5) * 20,
        vx: (random() - 0.5) * 30, vy: (random() - 0.5) * 30,
        life: 0.5, max: 0.5, size: 4 + random() * 4, color: '180,150,100',
      });
    }
  }

  function step(dt, playerInput) {
    let events = EVENT_NONE;
    if (state.phase === 'countdown') {
      state.countdownT -= dt;
      if (state.countdownT <= 0) {
        state.phase = 'racing';
        state.raceTime = 0;
      }
      return events;
    }
    if (state.phase !== 'racing') return events;

    state.raceTime += dt;
    const leader = Math.max(...state.cars.map((c) => c.progress));
    state.leaderProgress = leader;

    for (let i = 0; i < state.cars.length; i += 1) {
      const car = state.cars[i];
      let input;
      if (car.isPlayer && !car.finished) input = playerInput;
      else input = aiInput(car, state.ais[i] || autopilotAI(car), state.cars, state.raceTime, leader, dt);
      stepCar(car, input, dt);
      addSkid(car);
      addDust(car);
      updateProgress(car, state.raceTime);
    }
    const overlaps = resolveCollisions(state.cars);
    if (overlaps > 0) state.overlapSteps += 1;
    rankCars(state.cars);

    const player = playerCar();
    if (player) {
      if (player.position !== state.lastPlayerPos) {
        state.positionChanges += 1;
        state.lastPlayerPos = player.position;
      }
      if (player.finished && !state.playerFinishedAt) {
        state.playerFinishedAt = state.raceTime;
        events |= EVENT_PLAYER_FINISH;
      }
    }

    // Fade skid marks and particles.
    for (let i = state.skidMarks.length - 1; i >= 0; i -= 1) {
      state.skidMarks[i].life -= dt / SKID_FADE;
      if (state.skidMarks[i].life <= 0) state.skidMarks.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    // Timeout: force-finish stragglers on projected time so a race always ends.
    if (state.raceTime > RACE_TIMEOUT) {
      for (const car of state.cars) {
        if (!car.finished) {
          car.finished = true;
          car.finishTime = state.raceTime + (LAPS * LENGTH - car.progress) / 120;
          car.progress = LAPS * LENGTH;
        }
      }
    }

    if (state.cars.every((c) => c.finished)) {
      state.phase = 'finished';
      state.results = rankCars(state.cars).map((c) => ({
        name: c.name, type: c.type.key, color: c.color, number: c.number,
        time: c.finishTime, position: c.position, isPlayer: c.isPlayer,
      }));
      events |= EVENT_ALL_DONE;
    }
    return events;
  }

  // A throwaway AI state for the player car once it has finished (cruise mode).
  const autoCache = new Map();
  function autopilotAI(car) {
    if (!autoCache.has(car.id)) {
      autoCache.set(car.id, {
        driver: { skill: 0.95, offset: 0, trait: 'steady' },
        offset: 0, targetOffset: 0, overtakeUntil: 0, overtakeSide: 0, brakeLight: 0,
      });
    }
    return autoCache.get(car.id);
  }

  reset(state.playerTypeKey);
  return { state, reset, startRace, step, playerCar };
}
