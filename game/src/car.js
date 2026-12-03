// One car: arcade physics with a velocity vector that lags the heading, so hard
// steering at speed makes the tail step out (drift) instead of rotating on rails.
// Stats come from config.js, so the three cars really do feel different.
import { STEP } from './config.js';
import { nearestS, TRACK_HALF } from './track.js';

export function createCar(opts) {
  const c = {
    id: opts.id,
    name: opts.name,
    type: opts.type,
    color: opts.color,
    number: opts.number,
    isPlayer: !!opts.isPlayer,
    x: opts.x, y: opts.y, heading: opts.heading,
    vx: 0, vy: 0,
    speed: 0, slip: 0, slipSpeed: 0,
    offTrack: false,
    s: 0, lap: 1, progress: 0, finished: false, finishTime: 0,
    lastIndex: 0, prevS: 0,
    steerVis: 0,
  };
  return c;
}

/**
 * One fixed step. input: { throttle 0..1, brake 0..1, steer -1..1, handbrake }.
 * Returns nothing; mutates the car.
 */
export function stepCar(car, input, dt) {
  const st = car.type;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  // Split velocity into forward / lateral parts.
  let vF = car.vx * fx + car.vy * fy;
  let vL = -car.vx * fy + car.vy * fx;

  // Engine: tapering force so top speed is approached, never jumped to.
  if (input.throttle > 0) {
    const pull = input.throttle * st.accelForce * Math.max(0, 1 - vF / st.topSpeed);
    vF += pull * dt;
  }
  // Brake, then reverse if nearly stopped.
  if (input.brake > 0) {
    if (vF > 4) vF -= 240 * input.brake * dt;
    else vF = Math.max(-42, vF - 60 * input.brake * dt);
  }
  // Rolling drag.
  vF *= Math.exp(-0.22 * dt);

  // Steering: rate falls off at speed, rises with handling; handbrake loosens it.
  const speedFac = Math.min(1, Math.abs(vF) / 55) * (1 - 0.42 * Math.min(1, Math.abs(vF) / st.topSpeed));
  const rate = st.steerRate * (input.handbrake ? 1.55 : 1) * speedFac;
  const dir = vF < -1 ? -1 : 1;
  car.heading += input.steer * rate * dt * dir;
  car.steerVis = input.steer;

  // Lateral grip: the velocity direction is pulled toward the heading. Low grip
  // (or handbrake) leaves a sideways slide behind: that is the drift.
  const grip = input.handbrake ? 2.4 : st.grip;
  vL *= Math.exp(-grip * dt);

  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  car.vx = nfx * vF - nfy * vL;
  car.vy = nfy * vF + nfx * vL;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Off-track: grass drags hard and the car slows, so cutting corners costs time.
  const near = nearestS(car.x, car.y, car.lastIndex);
  car.lastIndex = near.index;
  car.offTrack = near.dist > TRACK_HALF;
  if (car.offTrack) {
    const drag = near.dist > TRACK_HALF + 28 ? 1.6 : 0.7;
    car.vx *= Math.exp(-drag * dt);
    car.vy *= Math.exp(-drag * dt);
  }

  car.speed = Math.hypot(car.vx, car.vy);
  car.slipSpeed = Math.abs(vL);
  car.slip = Math.atan2(Math.abs(vL), Math.max(1, Math.abs(vF)));

  // Arc-length bookkeeping: lap only rises when the finish line is crossed with
  // s wrapping from the end of the lap back to the start.
  car.prevS = car.s;
  car.s = near.s;
  return near;
}

/** Human-readable speed for the HUD: px/s shown as km/h. */
export function kmh(car) {
  return Math.round(car.speed);
}

export { STEP };
