// Everything the player sees: the track, the volcanic-island environment
// (stadium, city, grandstand, volcano, terraces, village, palms), the cars,
// and the follow camera. All decor positions were computed by brute force
// against the centreline (see /tmp/place.mjs): every element clears the
// asphalt edge by at least 40 px and sits 20 px from the next big element.
import { CURBS, CUM, CURV, LENGTH, N, POINTS, START, pointAt } from './track.js';
import { PALETTE, TRACK_HALF, TRACK_WIDTH, WORLD } from './config.js';
import { createRandom } from './random.js';
import { drawParticles, drawSkidMarks, drawSpeedLines } from './effects.js';

/** Decor layout, all in world coordinates (validated by the placement script). */
export const DECOR = {
  grandstand: { x: 600, y: 250, w: 700, h: 70 },
  stadium: { x: 960, y: 420, w: 440, h: 340 },
  city: { x: 620, y: 470, w: 280, h: 180 },
  terraces: { x: 80, y: 860, w: 320, h: 150 },
  village: { x: 1320, y: 280, w: 240, h: 120 },
  parking: { x: 600, y: 340, w: 220, h: 60 },
  volcano: { x: 1785, y: 965, r: 90 },
  warungs: [[540, 350], [860, 350], [1180, 350]],
  palms: [[1614, 1009], [127, 556], [1529, 485], [133, 331], [869, 378], [68, 222], [1461, 621], [1832, 766], [265, 732], [164, 66], [1636, 383], [333, 758], [543, 928], [1140, 832], [185, 747], [535, 347], [252, 826], [107, 420], [1479, 787], [1779, 123], [128, 667], [1856, 582], [140, 162], [1217, 858], [1307, 854], [817, 692]],
};

// Grass patches, fixed at import so the scenery never shimmers between frames.
const PATCHES = (() => {
  const rnd = createRandom(77);
  const list = [];
  for (let i = 0; i < 46; i += 1) {
    list.push({
      x: rnd() * WORLD.width, y: rnd() * WORLD.height,
      rx: 40 + rnd() * 130, ry: 25 + rnd() * 70,
      c: rnd() < 0.5 ? PALETTE.grassDark : PALETTE.grassLight, a: 0.25 + rnd() * 0.3,
    });
  }
  return list;
})();

function pathPoints(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function offsetPoints(sign, dist) {
  const out = [];
  for (let i = 0; i < N; i += 1) {
    const a = POINTS[i];
    const b = POINTS[(i + 1) % N];
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    // Left normal in y-down coords: (ty, -tx) / len.
    out.push({ x: a.x + (ty / len) * sign * dist, y: a.y + (-tx / len) * sign * dist });
  }
  return out;
}

// Outer-edge polylines, built once: curbs are drawn from these every frame.
const EDGE_OUTER = { 1: offsetPoints(1, TRACK_HALF), '-1': offsetPoints(-1, TRACK_HALF) };

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createCamera() {
  return { x: WORLD.width / 2, y: WORLD.height / 2, zoom: 1.2, mode: 'follow' };
}

export function updateCamera(cam, player, dt, viewW, viewH) {
  if (cam.mode === 'overview') {
    cam.x = WORLD.width / 2;
    cam.y = WORLD.height / 2;
    cam.zoom = Math.min(viewW / 1980, viewH / 1140);
    return;
  }
  const tx = player.x + player.vx * 0.3;
  const ty = player.y + player.vy * 0.3;
  const k = 1 - Math.exp(-dt / 0.12); // smoothing ~ lerp 0.08 per frame at 60 fps
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  const targetZoom = 1.2 - Math.min(0.2, player.speed / 900);
  cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2);
  // Clamp so no empty space outside the world shows (80 px margin allowed).
  const vw = viewW / cam.zoom;
  const vh = viewH / cam.zoom;
  cam.x = Math.min(WORLD.width + 80 - vw / 2, Math.max(vw / 2 - 80, cam.x));
  cam.y = Math.min(WORLD.height + 80 - vh / 2, Math.max(vh / 2 - 80, cam.y));
  // Keep the player on screen even when it leaves the world: the world
  // clamp above can push the player out of the frame (the top straight is
  // only 150 px from the world's edge, so a car that runs wide north goes
  // off the top of the screen). Pull the camera just enough to keep the
  // player inside a 60 px margin; otherwise the world clamp rules.
  const m = 60;
  const sx = (player.x - cam.x) * cam.zoom + viewW / 2;
  const sy = (player.y - cam.y) * cam.zoom + viewH / 2;
  if (sx < m) cam.x -= (m - sx) / cam.zoom;
  if (sx > viewW - m) cam.x += (sx - (viewW - m)) / cam.zoom;
  if (sy < m) cam.y -= (m - sy) / cam.zoom;
  if (sy > viewH - m) cam.y += (sy - (viewH - m)) / cam.zoom;
}

function drawGrass(ctx) {
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  for (const p of PATCHES) {
    ctx.globalAlpha = p.a;
    ctx.fillStyle = p.c;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTerraces(ctx) {
  const { x, y, w, h } = DECOR.terraces;
  const greens = ['#7cbd5d', '#6fb04f', '#5da244', '#4c8a38', '#3f7a30'];
  // Largest terrace first so the smaller ones layer on top of it.
  for (let i = 4; i >= 0; i -= 1) {
    ctx.fillStyle = greens[i];
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h, 46 + i * 30, 12 + i * 11, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h, 46 + i * 30, 12 + i * 11, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#2f6b2a';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('SAWAH BERTINGKAT', x + 8, y + 22);
}

function drawVolcano(ctx, t) {
  const { x, y, r } = DECOR.volcano;
  // Two-tone cone: dark rock on the shaded side, lighter on the sun side.
  ctx.fillStyle = PALETTE.volcanoRock;
  ctx.beginPath();
  ctx.moveTo(x - r, y + r * 0.55);
  ctx.lineTo(x - r * 0.22, y - r * 0.95);
  ctx.lineTo(x + r * 0.22, y - r * 0.95);
  ctx.lineTo(x + r, y + r * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.volcanoDark;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.95);
  ctx.lineTo(x + r * 0.22, y - r * 0.95);
  ctx.lineTo(x + r, y + r * 0.55);
  ctx.lineTo(x + r * 0.45, y + r * 0.55);
  ctx.closePath();
  ctx.fill();
  // Crater + lava glow.
  ctx.fillStyle = '#2e2f33';
  ctx.beginPath();
  ctx.ellipse(x, y - r * 0.92, r * 0.24, r * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff7a1a';
  ctx.beginPath();
  ctx.ellipse(x, y - r * 0.92, r * 0.13, r * 0.045, 0, 0, Math.PI * 2);
  ctx.fill();
  // ONE merged smoke puff above the crater (a single cloud, not blobs).
  const sway = Math.sin(t * 0.7) * 4;
  ctx.fillStyle = PALETTE.smoke;
  ctx.globalAlpha = 0.92;
  ctx.beginPath();
  ctx.ellipse(x + sway, y - r * 1.25, r * 0.42, r * 0.2, 0, 0, Math.PI * 2);
  ctx.ellipse(x + sway - r * 0.26, y - r * 1.12, r * 0.24, r * 0.15, 0, 0, Math.PI * 2);
  ctx.ellipse(x + sway + r * 0.28, y - r * 1.1, r * 0.22, r * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#2f6b2a';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('GUNUNG NUSA', x - r + 6, y + r * 0.55 - 8);
}

function drawVillage(ctx) {
  const { x, y, w, h } = DECOR.village;
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  rr(ctx, x - 4, y + 6, w + 8, h + 4, 8);
  ctx.fill();
  const houses = [[0, 0], [62, 0], [124, 0], [186, 0], [31, 58], [125, 58]];
  for (const [hx, hy] of houses) {
    const bx = x + hx;
    const by = y + hy;
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(bx, by + 16, 48, 30);
    ctx.fillStyle = '#8d5a2b';
    ctx.beginPath();
    ctx.moveTo(bx - 3, by + 18);
    ctx.lineTo(bx + 24, by);
    ctx.lineTo(bx + 51, by + 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5b3a1e';
    ctx.fillRect(bx + 19, by + 28, 10, 18);
  }
  ctx.fillStyle = '#2f6b2a';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('DESA SUKAMAJU', x + 4, y + h - 6);
}

function drawCity(ctx) {
  const { x, y, w, h } = DECOR.city;
  ctx.fillStyle = '#9aa0a8';
  rr(ctx, x, y, w, h, 6);
  ctx.fill();
  // Roads: one horizontal, two vertical.
  ctx.fillStyle = '#3b3e44';
  ctx.fillRect(x, y + 82, w, 16);
  ctx.fillRect(x + 88, y, 14, h);
  ctx.fillRect(x + 182, y, 14, h);
  // Plaza + fountain at the centre.
  ctx.fillStyle = '#cbb98f';
  ctx.fillRect(x + 104, y + 104, 76, 56);
  ctx.fillStyle = PALETTE.water;
  ctx.beginPath();
  ctx.arc(x + 142, y + 132, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f5f5f5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x + 142, y + 132, 16, 0, Math.PI * 2);
  ctx.stroke();
  // 12 buildings on a grid: 8 small, 3 medium, 1 landmark tower.
  const roofs = ['#c2703d', '#5b6b7a', '#2e7d7b', '#e8dcc0'];
  const small = [[8, 8], [48, 8], [118, 8], [212, 8], [8, 44], [48, 44], [212, 44], [118, 44]];
  const medium = [[8, 116], [48, 116], [212, 116]];
  function building(bx, by, bw, bh, roof, shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(bx + shadow, by + shadow, bw, bh);
    ctx.fillStyle = roof;
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(bx, by, bw, 4);
  }
  small.forEach(([bx, by], i) => building(x + bx, y + by, 30, 24, roofs[i % 4], 6));
  medium.forEach(([bx, by], i) => building(x + bx, y + by, 44, 34, roofs[(i + 1) % 4], 10));
  // Landmark: Menara Nusa, 60x60 + 3-tier roof + antenna.
  const lx = x + 196;
  const ly = y + 100;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(lx + 16, ly + 16, 60, 60);
  ctx.fillStyle = '#2e7d7b';
  ctx.fillRect(lx, ly, 60, 60);
  ctx.fillStyle = '#c2703d';
  ctx.fillRect(lx + 6, ly - 12, 48, 12);
  ctx.fillRect(lx + 14, ly - 22, 32, 10);
  ctx.fillRect(lx + 22, ly - 30, 16, 8);
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(lx + 30, ly - 30);
  ctx.lineTo(lx + 30, ly - 48);
  ctx.stroke();
  ctx.fillStyle = '#ff5252';
  ctx.beginPath();
  ctx.arc(lx + 30, ly - 48, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2f6b2a';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('KOTA NUSA', x + 6, y + h - 6);
}

function drawStadium(ctx) {
  const { x, y, w, h } = DECOR.stadium;
  // Roof ring, 25 px.
  ctx.fillStyle = PALETTE.roofDark;
  rr(ctx, x, y, w, h, 26);
  ctx.fill();
  // Three stand bands: outer blue, middle white, inner red (not dots).
  rr(ctx, x + 25, y + 25, w - 50, h - 50, 18);
  ctx.fillStyle = PALETTE.standBlue;
  ctx.fill();
  rr(ctx, x + 45, y + 45, w - 90, h - 90, 14);
  ctx.fillStyle = PALETTE.standWhite;
  ctx.fill();
  rr(ctx, x + 65, y + 65, w - 130, h - 130, 10);
  ctx.fillStyle = PALETTE.standRed;
  ctx.fill();
  // Pitch with full markings.
  const fx = x + 85;
  const fy = y + 85;
  const fw = w - 170;
  const fh = h - 170;
  ctx.fillStyle = '#3d9b4f';
  ctx.fillRect(fx, fy, fw, fh);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.strokeRect(fx + 4, fy + 4, fw - 8, fh - 8);
  ctx.beginPath();
  ctx.moveTo(fx + fw / 2, fy + 4);
  ctx.lineTo(fx + fw / 2, fy + fh - 4);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(fx + fw / 2, fy + fh / 2, 26, 0, Math.PI * 2);
  ctx.stroke();
  // Penalty boxes + goals, both ends.
  ctx.strokeRect(fx + 4, fy + fh / 2 - 42, 34, 84);
  ctx.strokeRect(fx + fw - 38, fy + fh / 2 - 42, 34, 84);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(fx - 2, fy + fh / 2 - 14, 6, 28);
  ctx.fillRect(fx + fw - 4, fy + fh / 2 - 14, 6, 28);
  // Crowd dots on the red band, dense.
  const rnd = createRandom(31);
  ctx.fillStyle = '#ffd54f';
  for (let i = 0; i < 260; i += 1) {
    const px = x + 70 + rnd() * (w - 140);
    const py = y + 70 + rnd() * (h - 140);
    if (px > fx - 6 && px < fx + fw + 6 && py > fy - 6 && py < fy + fh + 6) continue;
    ctx.fillRect(px, py, 3, 3);
  }
  // Four floodlight poles at the corners.
  for (const [lx, ly] of [[x + 8, y + 8], [x + w - 8, y + 8], [x + 8, y + h - 8], [x + w - 8, y + h - 8]]) {
    ctx.fillStyle = '#cfd8dc';
    ctx.beginPath();
    ctx.arc(lx, ly, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff59d';
    ctx.beginPath();
    ctx.arc(lx, ly, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('STADION NUSA', x + 12, y + 20);
}

function drawGrandstand(ctx) {
  const { x, y, w, h } = DECOR.grandstand;
  // Thin roof strip on top.
  ctx.fillStyle = PALETTE.roofDark;
  ctx.fillRect(x, y - 8, w, 8);
  ctx.fillStyle = '#37474f';
  ctx.fillRect(x, y, w, h);
  const rows = ['#5b6b7a', '#eceff1', '#d32f2f', '#1976d2'];
  const rnd = createRandom(55);
  for (let r = 0; r < 4; r += 1) {
    const ry = y + 6 + r * 16;
    ctx.fillStyle = rows[r];
    ctx.fillRect(x + 4, ry, w - 8, 13);
    // Dense crowd dots so the stand reads as packed.
    for (let px = x + 8; px < x + w - 8; px += 7) {
      ctx.fillStyle = ['#ffd54f', '#ff8a65', '#81d4fa', '#a5d6a7', '#ce93d8'][(Math.floor(px / 7) + r) % 5];
      ctx.fillRect(px, ry + 4, 4, 5);
    }
  }
  void rnd;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('TRIBUN UTAMA', x + 8, y + h + 16);
}

function drawParking(ctx) {
  const { x, y, w, h } = DECOR.parking;
  ctx.fillStyle = '#4a4d52';
  rr(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i += 1) {
    ctx.strokeRect(x + 8 + i * 52, y + 6, 44, 22);
    ctx.strokeRect(x + 8 + i * 52, y + 32, 44, 22);
  }
  const colors = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#8e24aa', '#fb8c00', '#00acc1', '#eceff1'];
  for (let i = 0; i < 8; i += 1) {
    const px = x + 12 + (i % 4) * 52;
    const py = y + 10 + Math.floor(i / 4) * 26;
    ctx.fillStyle = colors[i];
    rr(ctx, px, py, 36, 14, 3);
    ctx.fill();
  }
}

function drawWarung(ctx, wx, wy) {
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(wx + 3, wy + 3, 34, 24);
  ctx.fillStyle = '#8d5a2b';
  ctx.fillRect(wx, wy + 12, 34, 14);
  // Striped awning.
  for (let i = 0; i < 5; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#d32f2f' : '#f5f5f5';
    ctx.fillRect(wx + i * 7, wy, 7, 12);
  }
  ctx.fillStyle = '#ffd54f';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.fillText('WARUNG', wx, wy + 34);
}

function drawPalm(ctx, x, y) {
  ctx.strokeStyle = '#7a5230';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + 3, y - 10, x + 6, y - 16);
  ctx.stroke();
  ctx.fillStyle = '#2e7d32';
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(x + 6 + Math.cos(a) * 9, y - 16 + Math.sin(a) * 6, 10, 4, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#6d4c41';
  ctx.beginPath();
  ctx.arc(x + 4, y - 13, 2.5, 0, Math.PI * 2);
  ctx.arc(x + 9, y - 12, 2.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawTrack(ctx) {
  // Border, then asphalt.
  pathPoints(ctx, POINTS);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.asphaltEdge;
  ctx.lineWidth = TRACK_WIDTH + 8;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();
  // Edge lines, 4 px inside the asphalt edge.
  for (const side of [1, -1]) {
    pathPoints(ctx, offsetPoints(side, TRACK_HALF - 4));
    ctx.strokeStyle = PALETTE.lineWhite;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.9;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Centre dashed line.
  pathPoints(ctx, POINTS);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 22]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Curbs: red/white blocks on the OUTER edge of every real corner.
  for (const run of CURBS) {
    const edge = EDGE_OUTER[run.sign];
    for (let i = run.start; i < run.end; i += 1) {
      const a = edge[i];
      const b = edge[(i + 1) % N];
      ctx.strokeStyle = Math.floor(CUM[i] / 18) % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  // Checkered start/finish line at s = 0.
  const p = pointAt(0);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  const tx = Math.cos(p.angle);
  const ty = Math.sin(p.angle);
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 10; col += 1) {
      const cx = p.x + nx * (-TRACK_HALF + col * 10 + 5) + tx * (row * 10 - 10);
      const cy = p.y + ny * (-TRACK_HALF + col * 10 + 5) + ty * (row * 10 - 10);
      ctx.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#ffffff';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(p.angle);
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }
  }
}

/** Draw one car top-down: real shape, cabin, glass, wheels, spoiler, number. */
export function drawCar(ctx, car) {
  const st = car.type;
  const L = st.length;
  const W = st.width;
  ctx.save();
  ctx.translate(car.x, car.y);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(2, 3, L / 2 + 2, W / 2 + 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.heading);
  // Wheels.
  ctx.fillStyle = '#141414';
  const wy = W / 2 - 1;
  for (const [wx, wwy] of [[-L * 0.32, -wy], [L * 0.32, -wy], [-L * 0.32, wy], [L * 0.32, wy]]) {
    ctx.fillRect(wx - 5, wwy - 2, 10, 5);
  }
  // Body: tapered nose, rounded tail.
  ctx.beginPath();
  ctx.moveTo(-L / 2 + 4, -W / 2 + 2);
  ctx.lineTo(L * 0.28, -W / 2);
  ctx.quadraticCurveTo(L / 2 - 2, -W / 2 + 2, L / 2, 0);
  ctx.quadraticCurveTo(L / 2 - 2, W / 2 - 2, L * 0.28, W / 2);
  ctx.lineTo(-L / 2 + 4, W / 2 - 2);
  ctx.quadraticCurveTo(-L / 2 - 2, 0, -L / 2 + 4, -W / 2 + 2);
  ctx.closePath();
  ctx.fillStyle = car.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Hood + boot shut lines.
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(L * 0.22, -W / 2 + 2);
  ctx.lineTo(L * 0.22, W / 2 - 2);
  ctx.moveTo(-L * 0.3, -W / 2 + 2);
  ctx.lineTo(-L * 0.3, W / 2 - 2);
  ctx.stroke();
  // Cabin + glass.
  const cabL = L * st.cabin;
  const cabW = W * st.cabinH;
  const cabX = -L * 0.02;
  ctx.fillStyle = '#1d2733';
  rr(ctx, cabX - cabL / 2, -cabW / 2, cabL, cabW, 4);
  ctx.fill();
  ctx.fillStyle = '#9fd8ef';
  ctx.fillRect(cabX + cabL / 2 - 5, -cabW / 2 + 2, 3, cabW - 4);
  ctx.fillRect(cabX - cabL / 2 + 2, -cabW / 2 + 2, 3, cabW - 4);
  // Spoiler (Garuda only).
  if (st.spoiler) {
    ctx.fillStyle = '#222';
    ctx.fillRect(-L / 2 - 3, -W / 2 - 1, 4, W + 2);
    ctx.fillStyle = car.color;
    ctx.fillRect(-L / 2 - 3, -W / 2 - 1, 2, W + 2);
  }
  // Race number on the roof.
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.max(9, Math.round(W * 0.62))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), cabX, 0);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // Headlights / taillights (brake glow when braking).
  ctx.fillStyle = '#fff8c4';
  ctx.fillRect(L / 2 - 2, -W / 2 + 3, 2, 4);
  ctx.fillRect(L / 2 - 2, W / 2 - 7, 2, 4);
  ctx.fillStyle = car.braking ? '#ff1744' : '#c62828';
  ctx.fillRect(-L / 2, -W / 2 + 3, 2, 4);
  ctx.fillRect(-L / 2, W / 2 - 7, 2, 4);
  ctx.restore();
  // Player marker: yellow chevron above the car (screen-aligned).
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 30);
    ctx.fillStyle = '#ffeb3b';
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-7, -4);
    ctx.lineTo(7, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Paint the world. `view` is { w, h, cam, t, showHud } — HUD is drawn by hud.js
 * on top; this only paints world + cars + speed lines.
 */
export function drawWorld(ctx, state, view) {
  const { cam } = view;
  ctx.save();
  // Grass under everything, edge to edge: the overview never shows bare page.
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.translate(view.w / 2, view.h / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawGrass(ctx);
  drawTerraces(ctx);
  drawVolcano(ctx, view.t);
  drawVillage(ctx);
  drawCity(ctx);
  drawStadium(ctx);
  drawGrandstand(ctx);
  drawParking(ctx);
  for (const [wx, wy] of DECOR.warungs) drawWarung(ctx, wx, wy);
  for (const [px, py] of DECOR.palms) drawPalm(ctx, px, py);
  drawTrack(ctx);
  drawSkidMarks(ctx, state.skidMarks);
  drawParticles(ctx, state.particles);
  const order = [...state.cars].sort((a, b) => (a.position || 6) - (b.position || 6));
  for (const car of order) drawCar(ctx, car);
  ctx.restore();
  drawSpeedLines(ctx, view.w, view.h, state.cars.find((c) => c.isPlayer)?.speed ?? 0);
}

export { LENGTH };
