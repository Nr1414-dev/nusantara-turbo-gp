// The AI drivers, rebuilt on the centreline: no nearest-waypoint chasing.
// Each driver aims at a point on the centreline ahead of it (pure pursuit),
// on its own preferred lateral offset, braking from the curvature it can see
// coming, and moving off its line to pass a slower car ahead.
import { LENGTH, nearestS, pointAt, targetSpeedAt } from './track.js';

/** Per-driver state that lives between steps (overtake plans, rubber-band). */
export function createAI(driver) {
  return {
    driver,
    offset: driver.offset,
    targetOffset: driver.offset,
    overtakeTarget: null,
    overtakeUntil: 0,
    overtakeSide: 0,
    brakeLight: 0,
  };
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Decide one step of input for `car`. `cars` is the whole field, `raceTime` the
 * clock in seconds, `leaderProgress` the leader's P for the rubber-band.
 */
export function aiInput(car, ai, cars, raceTime, leaderProgress, dt) {
  const st = car.type;
  const drv = ai.driver;
  const near = nearestS(car.x, car.y, car.lastIndex);
  const s = near.s;

  // --- Overtake: a car ahead, close, and not clearly faster than us --------
  // The plan persists until the pass is done (the other car is behind us) or
  // 4 s pass; a half-finished overtake that snaps back to the racing line is
  // how cars end up sitting on top of each other.
  if (ai.overtakeTarget !== null) {
    const t = cars.find((c) => c.id === ai.overtakeTarget);
    const done = !t || t.progress < car.progress - 25 || raceTime > ai.overtakeUntil;
    if (done) {
      ai.overtakeTarget = null;
      ai.targetOffset = drv.offset;
    }
  }
  if (ai.overtakeTarget === null) {
    let ahead = null;
    let aheadGap = Infinity;
    for (const other of cars) {
      if (other === car || other.finished) continue;
      const ds = other.progress - car.progress;
      if (ds > 0 && ds < 95 && ds < aheadGap) {
        aheadGap = ds;
        ahead = other;
      }
    }
    if (ahead && ahead.speed < car.speed + 12) {
      const aheadNear = nearestS(ahead.x, ahead.y, ahead.lastIndex);
      const side = aheadNear.lateral >= 0 ? -1 : 1;
      ai.overtakeTarget = ahead.id;
      ai.overtakeSide = side;
      ai.targetOffset = clamp(drv.offset + side * 34, -36, 36);
      ai.overtakeUntil = raceTime + 4;
    }
  }

  // --- Follow: never drive into the car directly ahead --------------------
  // If a rival is right in front of us on our line and slower, lift off to
  // its speed instead of ramming it. Without this, equal-pace cars grind
  // bumper-to-bumper through every corner. While an overtake is under way
  // (we have already moved off-line to the side) the cap is lifted, or no
  // straight-line pass could ever be completed.
  let followCap = Infinity;
  if (ai.overtakeTarget === null) {
    let best = null;
    let bestDs = Infinity;
    for (const other of cars) {
      if (other === car || other.finished) continue;
      const ds = other.progress - car.progress;
      if (ds > 0 && ds < 85 && ds < bestDs) {
        bestDs = ds;
        best = other;
      }
    }
    if (best) {
      const bestNear = nearestS(best.x, best.y, best.lastIndex);
      const myNear = nearestS(car.x, car.y, car.lastIndex);
      if (Math.abs(bestNear.lateral - myNear.lateral) < 24) {
        followCap = best.speed + (bestDs < 40 ? 0 : 6);
      }
    }
  }
  // --- Separation: don't aim at a spot another car already occupies --------
  // When a rival is close, shift the aim point sideways away from it. This
  // is steering, not a physics repulsion: cars fan out instead of grinding.
  let avoid = 0;
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const d = Math.hypot(dx, dy);
    if (d < 60 && d > 0.01) {
      const otherNear = nearestS(other.x, other.y, other.lastIndex);
      const dir = otherNear.lateral >= 0 ? -1 : 1;
      avoid += dir * (1 - d / 60) * 22;
    }
  }

  // --- Racing line: drift back toward the preferred offset ----------------
  ai.offset += (ai.targetOffset - ai.offset) * Math.min(1, dt * 1.4);
  const effOffset = clamp(ai.offset + avoid, -38, 38);

  // --- Pure pursuit target -------------------------------------------------
  // Lookahead grows with speed. Too short a lookahead on a fold (the hairpin
  // bay) puts the target point BEHIND the car, and chasing a point behind
  // you is how a car ends up doing donuts: if the target is more than ~109
  // deg off the nose, brake and turn gently instead of chasing it at full lock.
  const lookahead = 50 + car.speed * 0.9;
  const tp = pointAt(s + lookahead);
  // Target point shifted sideways by the driver's offset (normal = left of tangent).
  const nx = -Math.sin(tp.angle);
  const ny = Math.cos(tp.angle);
  const tx = tp.x + nx * effOffset;
  const ty = tp.y + ny * effOffset;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const aimErr = angleDiff(wantAngle, car.heading);
  let steer = clamp(aimErr * 2.4, -1, 1);
  let targetBehind = false;
  if (Math.abs(aimErr) > 1.9) {
    targetBehind = true;
    steer = clamp(aimErr * 1.2, -0.6, 0.6);
  }

  // --- Cornering speed: brake BEFORE the sharpest point --------------------
  // Character lives here: the straight-line specialist is quicker where the
  // road is open, the corner specialist where it bends; both end up on the
  // same lap time, so the field stays tight.
  const cornerAhead = targetSpeedAt(s);
  let target = cornerAhead * drv.skill * (drv.pace ?? 1);
  if (drv.trait === 'corner') target *= cornerAhead < 120 ? 1.05 : 0.99;
  if (drv.trait === 'straight') target *= cornerAhead > 160 ? 1.04 : 0.99;
  // One shared straight-line cap for the AI: without it the 178-215 top-speed
  // spread strings the field out on every straight and no pass ever happens
  // at speed. The player's own car keeps its full top speed.
  target = Math.min(target, st.topSpeed, 192, followCap);

  // Rubber-band, very light: only when more than 3 s behind the leader.
  const gapS = (leaderProgress - car.progress) / Math.max(40, car.speed);
  if (gapS > 3) target *= 1.05;
  else if (gapS < -3) target *= 0.97;

  // Off-track: steer back to the middle and lift off.
  if (near.dist > 50) {
    const cp = pointAt(s + 40);
    const backAngle = Math.atan2(cp.y - car.y, cp.x - car.x);
    steer = clamp(angleDiff(backAngle, car.heading) * 2.4, -1, 1);
    target = Math.min(target, 95);
  }

  const throttle = targetBehind ? 0 : car.speed < target ? 1 : 0;
  const brake = targetBehind || car.speed > target + 6 ? 1 : 0;
  ai.brakeLight = brake;
  return { throttle, brake, steer, handbrake: false };
}

/** The same driver, used as the player's autopilot for screenshots and demos.
 *  `boost` multiplies the autopilot's pace (the action shot uses 1.07 so the
 *  player fights at the front instead of cruising mid-pack). */
export function autopilotInput(car, cars, raceTime, dt, boost = 1) {
  const fake = { driver: { skill: 1.0 * boost, offset: 0, trait: 'steady' }, offset: 0, targetOffset: 0, overtakeTarget: null, overtakeUntil: 0, overtakeSide: 0, brakeLight: 0 };
  const leader = Math.max(...cars.map((c) => c.progress));
  return aiInput(car, fake, cars, raceTime, leader, dt);
}
