// The HUD and the screens: menu with car select, countdown lights, lap /
// position / speed / time readouts, the minimap, and the results table.
// Nothing here touches the race rules; it only reads world state.
import { CAR_TYPE_KEYS, CAR_TYPES, LAPS, PALETTE } from './config.js';
import { LENGTH, POINTS } from './track.js';

export const SCREEN_MENU = 'menu';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_RESULTS = 'results';

function fmtTime(t) {
  if (!Number.isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
}

function text(ctx, str, x, y, size, color, weight = 'bold', align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.fillText(str, x, y);
  ctx.textAlign = 'left';
}

/** Buttons the menu / results screens offer, in screen coordinates. */
export function menuButtons(w, h) {
  const cardW = 250;
  const gap = 24;
  const total = cardW * 3 + gap * 2;
  const x0 = (w - total) / 2;
  const y0 = h * 0.42;
  const cards = CAR_TYPE_KEYS.map((key, i) => ({
    key, x: x0 + i * (cardW + gap), y: y0, w: cardW, h: 150,
  }));
  return {
    cards,
    start: { x: w / 2 - 110, y: y0 + 175, w: 220, h: 52 },
  };
}

export function resultsButtons(w, h) {
  return {
    again: { x: w / 2 - 110, y: h - 78, w: 220, h: 52 },
  };
}

function hit(b, x, y) {
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

/** Handle a click on a screen; returns 'start:<key>' | 'again' | 'mute' | null. */
export function handleClick(screen, x, y, w, h, selectedKey, muted) {
  const muteBtn = { x: w - 148, y: 12, w: 136, h: 30 };
  if (hit(muteBtn, x, y)) return 'mute';
  if (screen === SCREEN_MENU) {
    const btns = menuButtons(w, h);
    for (const c of btns.cards) if (hit(c, x, y)) return `select:${c.key}`;
    if (hit(btns.start, x, y)) return `start:${selectedKey}`;
  }
  if (screen === SCREEN_RESULTS) {
    if (hit(resultsButtons(w, h).again, x, y)) return 'again';
  }
  return null;
}

function drawMinimap(ctx, state, w, h) {
  const mw = 180;
  const mh = 120;
  const mx = w - mw - 16;
  const my = h - mh - 16;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, mh, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const sx = mw / 1980;
  const sy = mh / 1140;
  ctx.save();
  ctx.translate(mx + 6, my + 6);
  ctx.scale((mw - 12) / 1920, (mh - 12) / 1080);
  void sx;
  void sy;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(POINTS[0].x, POINTS[0].y);
  for (let i = 1; i < POINTS.length; i += 1) ctx.lineTo(POINTS[i].x, POINTS[i].y);
  ctx.closePath();
  ctx.stroke();
  for (const car of state.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(car.x, car.y, car.isPlayer ? 11 : 8, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHud(ctx, state, w, h, muted, speedOverride = null) {
  const player = state.cars.find((c) => c.isPlayer);
  // Top-left: lap + position.
  panel(ctx, 12, 12, 208, 64);
  text(ctx, `LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 24, 20, 24, PALETTE.hudText);
  text(ctx, `POS ${player.position}/6`, 24, 48, 18, PALETTE.hudAccent);
  // Top-centre: race time.
  panel(ctx, w / 2 - 90, 12, 180, 40);
  text(ctx, fmtTime(state.raceTime), w / 2, 20, 22, PALETTE.hudText, 'bold', 'center');
  // Top-right: mute button.
  panel(ctx, w - 148, 12, 136, 30);
  text(ctx, muted ? 'SUARA: OFF' : 'SUARA: ON', w - 80, 18, 15, PALETTE.hudText, 'bold', 'center');
  // Bottom-left: speed, big and orange-yellow. On the results screen the
  // race is over, so the readout is 0 (the world keeps simulating behind
  // the table, but the car is no longer racing).
  const shownSpeed = speedOverride ?? player.speed;
  panel(ctx, 12, h - 76, 190, 64);
  text(ctx, `${Math.round(shownSpeed)}`, 24, h - 72, 40, '#ffb300');
  text(ctx, 'km/jam', 118, h - 44, 16, PALETTE.hudMuted);
  drawMinimap(ctx, state, w, h);
  // "FINISH!" banner while the field finishes up.
  if (player.finished && state.phase !== 'finished') {
    panel(ctx, w / 2 - 130, h / 2 - 120, 260, 52);
    text(ctx, 'FINISH! Menunggu yang lain...', w / 2, h / 2 - 108, 18, '#7CFC00', 'bold', 'center');
  }
}

function drawCountdown(ctx, state, w, h) {
  const t = state.countdownT;
  const n = t > 2.6 ? '3' : t > 1.6 ? '2' : t > 0.6 ? '1' : 'GO!';
  // Lights.
  const cx = w / 2;
  for (let i = 0; i < 3; i += 1) {
    const on = (3 - i) <= (3.6 - t);
    ctx.fillStyle = on ? '#ff1744' : '#37474f';
    ctx.beginPath();
    ctx.arc(cx - 60 + i * 60, h * 0.3, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = n === 'GO!' ? '#7CFC00' : '#ffffff';
  ctx.font = 'bold 92px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 12;
  ctx.fillText(n, cx, h * 0.52);
  ctx.shadowBlur = 0;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawMenu(ctx, state, w, h, selectedKey) {
  ctx.fillStyle = 'rgba(10,14,20,0.55)';
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'NUSANTARA TURBO GP', w / 2, h * 0.1, 54, '#ffffff', 'bold', 'center');
  text(ctx, 'RACE THE VOLCANIC CIRCUIT  •  6 MOBIL  •  3 LAP', w / 2, h * 0.1 + 62, 20, PALETTE.hudAccent, 'bold', 'center');
  const btns = menuButtons(w, h);
  for (const card of btns.cards) {
    const t = CAR_TYPES[card.key];
    const sel = card.key === selectedKey;
    ctx.fillStyle = sel ? 'rgba(255,179,0,0.25)' : PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(card.x, card.y, card.w, card.h, 10);
    ctx.fill();
    ctx.strokeStyle = sel ? '#ffb300' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = sel ? 3 : 1;
    ctx.stroke();
    // Car silhouette, drawn big.
    ctx.save();
    ctx.translate(card.x + card.w / 2, card.y + 58);
    ctx.rotate(0);
    const L = t.length * 2.6;
    const Wd = t.width * 2.6;
    ctx.fillStyle = t.color;
    ctx.beginPath();
    ctx.moveTo(-L / 2 + 8, -Wd / 2 + 3);
    ctx.lineTo(L * 0.28, -Wd / 2);
    ctx.quadraticCurveTo(L / 2 - 3, -Wd / 2 + 3, L / 2, 0);
    ctx.quadraticCurveTo(L / 2 - 3, Wd / 2 - 3, L * 0.28, Wd / 2);
    ctx.lineTo(-L / 2 + 8, Wd / 2 - 3);
    ctx.quadraticCurveTo(-L / 2 - 3, 0, -L / 2 + 8, -Wd / 2 + 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d2733';
    ctx.beginPath();
    ctx.roundRect(-L * 0.02 - (L * t.cabin) / 2, -(Wd * t.cabinH) / 2, L * t.cabin, Wd * t.cabinH, 6);
    ctx.fill();
    if (t.spoiler) {
      ctx.fillStyle = '#222';
      ctx.fillRect(-L / 2 - 6, -Wd / 2 - 2, 6, Wd + 4);
    }
    ctx.restore();
    text(ctx, t.name, card.x + 16, card.y + 96, 22, '#ffffff');
    text(ctx, t.kind, card.x + 16, card.y + 120, 13, PALETTE.hudMuted);
    text(ctx, `Aks ${t.accel}  Top ${t.top}  Handling ${t.handling}`, card.x + 16, card.y + 136, 12, PALETTE.hudAccent);
  }
  const s = btns.start;
  ctx.fillStyle = '#ffb300';
  ctx.beginPath();
  ctx.roundRect(s.x, s.y, s.w, s.h, 10);
  ctx.fill();
  text(ctx, 'MULAI BALAPAN', w / 2, s.y + 16, 20, '#1a1a1a', 'bold', 'center');
  text(ctx, 'Kontrol: Panah / WASD = gas, rem, belok  •  Spasi = rem tangan  •  P = jeda  •  M = suara', w / 2, h - 28, 14, PALETTE.hudMuted, 'normal', 'center');
}

function drawResults(ctx, state, w, h) {
  ctx.fillStyle = 'rgba(10,14,20,0.62)';
  ctx.fillRect(0, 0, w, h);
  const tw = 560;
  const tx = w / 2 - tw / 2;
  const ty = h * 0.16;
  panel(ctx, tx, ty, tw, 300);
  text(ctx, 'HASIL BALAPAN', w / 2, ty + 14, 30, '#ffffff', 'bold', 'center');
  const player = state.cars.find((c) => c.isPlayer);
  text(ctx, `Kamu finis ${player.position} dari 6 — ${fmtTime(player.finishTime)}`, w / 2, ty + 52, 16, PALETTE.hudAccent, 'bold', 'center');
  let y = ty + 92;
  for (const r of state.results) {
    const gap = r.position === 1 ? '' : `+${(r.time - state.results[0].time).toFixed(3)} dtk`;
    ctx.fillStyle = r.isPlayer ? 'rgba(255,179,0,0.2)' : 'transparent';
    ctx.fillRect(tx + 12, y - 4, tw - 24, 28);
    text(ctx, `${r.position}`, tx + 28, y, 17, r.isPlayer ? '#ffb300' : '#ffffff');
    text(ctx, `${r.name}  (${r.type})`, tx + 64, y, 17, r.isPlayer ? '#ffb300' : '#ffffff');
    text(ctx, fmtTime(r.time), tx + tw - 150, y, 17, '#ffffff');
    text(ctx, gap, tx + tw - 60, y, 13, PALETTE.hudMuted);
    y += 30;
  }
  const b = resultsButtons(w, h).again;
  ctx.fillStyle = '#ffb300';
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  text(ctx, 'MAIN LAGI', w / 2, b.y + 16, 20, '#1a1a1a', 'bold', 'center');
}

/** Paint the screen for the current phase, over the world already drawn. */
export function drawScreen(ctx, state, screen, w, h, opts) {
  if (screen === SCREEN_MENU) {
    drawMenu(ctx, state, w, h, opts.selectedKey);
    return;
  }
  if (screen === SCREEN_COUNTDOWN) {
    drawHud(ctx, state, w, h, opts.muted);
    drawCountdown(ctx, state, w, h);
    return;
  }
  if (screen === SCREEN_RESULTS) {
    drawHud(ctx, state, w, h, opts.muted, 0);
    drawResults(ctx, state, w, h);
    return;
  }
  drawHud(ctx, state, w, h, opts.muted);
}

export { fmtTime, LENGTH };
