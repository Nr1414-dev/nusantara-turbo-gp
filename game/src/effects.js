// Speed lines, dust and drifting smoke. The data lives in world.js; this
// module only paints it, so the feel stays visible without any sound.
import { PALETTE } from './config.js';

/** Streaks at the screen edges while the player is flat out. */
export function drawSpeedLines(ctx, w, h, speedKmh) {
  if (speedKmh < 150) return;
  const n = Math.min(10, Math.floor((speedKmh - 140) / 5));
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < n; i += 1) {
    const y = ((i * 97 + 31) % 100) / 100 * h;
    const len = 40 + ((i * 53) % 60);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(len, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w, y + 40);
    ctx.lineTo(w - len, y + 40);
    ctx.stroke();
  }
  ctx.restore();
}

/** Skid marks: short dark strokes that fade over two seconds. */
export function drawSkidMarks(ctx, marks) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const m of marks) {
    ctx.strokeStyle = `rgba(20,20,20,${0.55 * m.life})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Dust and tyre smoke puffs. */
export function drawParticles(ctx, particles) {
  ctx.save();
  for (const p of particles) {
    const a = Math.max(0, p.life / p.max) * 0.5;
    ctx.fillStyle = `rgba(${p.color},${a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1.6 - p.life / p.max), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export { PALETTE };
