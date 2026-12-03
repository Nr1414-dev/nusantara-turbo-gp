// Every tuning number and colour in one place. Speeds are px/s on screen; the
// HUD shows the same number as km/h, so a car at 180 px/s reads 180 km/h.
export const WORLD = { width: 1920, height: 1080 };
export const STEP = 1 / 60;
export const LAPS = 3;
export const CAR_COUNT = 6;

/** The simulation's track: asphalt this wide, in px. */
export const TRACK_WIDTH = 100;
export const TRACK_HALF = TRACK_WIDTH / 2;

/** Three player cars with silhouettes that are really different, not just recolours. */
export const CAR_TYPES = {
  KANCIL: {
    key: 'KANCIL', name: 'KANCIL', kind: 'Hatchback',
    length: 36, width: 20, cabin: 0.42, cabinH: 0.78, spoiler: false,
    accel: 9, top: 6, handling: 9,
    accelForce: 175, topSpeed: 178, steerRate: 3.15, grip: 10.5,
    color: '#e53935', desc: 'Lincah di tikungan, akselerasi kilat',
  },
  KOMODO: {
    key: 'KOMODO', name: 'KOMODO', kind: 'Sedan',
    length: 42, width: 20, cabin: 0.5, cabinH: 0.72, spoiler: false,
    accel: 7, top: 7, handling: 7,
    accelForce: 143, topSpeed: 195, steerRate: 2.7, grip: 8.5,
    color: '#1e88e5', desc: 'Seimbang di semua sektor',
  },
  GARUDA: {
    key: 'GARUDA', name: 'GARUDA', kind: 'GT',
    length: 48, width: 18, cabin: 0.46, cabinH: 0.62, spoiler: true,
    accel: 5, top: 10, handling: 5,
    accelForce: 120, topSpeed: 215, steerRate: 2.3, grip: 7,
    color: '#fdd835', desc: 'Raja lurusan, butuh rem lebih awal',
  },
};
export const CAR_TYPE_KEYS = ['KANCIL', 'KOMODO', 'GARUDA'];

/** The five AI drivers: different strengths, different racing lines.
 *  Skills stay within +/-1% so the whole field finishes within a few seconds
 *  of each other; character comes from WHERE each driver is fast (straights
 *  vs corners) and how they overtake, not from raw pace.
 *  `pace` calibrates each driver+car combo to the same solo lap time
 *  (measured: Raka 50.45, Sinta 43.57, Bimo 46.87, Dewi 47.90, Agus 45.32;
 *  median 46.87): without it the twisty track makes the high-grip cars
 *  minutes faster over a race than the low-grip ones. */
export const AI_DRIVERS = [
  { name: 'Raka', style: 'Raja Lurusan', skill: 0.99, pace: 1.092, offset: -34, color: '#8e24aa', type: 'GARUDA', trait: 'straight' },
  { name: 'Sinta', style: 'Ratu Tikungan', skill: 0.995, pace: 0.910, offset: 34, color: '#43a047', type: 'KANCIL', trait: 'corner' },
  { name: 'Bimo', style: 'Penyalip Agresif', skill: 1.0, pace: 1.0, offset: 0, color: '#fb8c00', type: 'KOMODO', trait: 'overtake' },
  { name: 'Dewi', style: 'Konsisten', skill: 1.005, pace: 1.027, offset: -17, color: '#00acc1', type: 'KOMODO', trait: 'steady' },
  { name: 'Agus', style: 'Stabil', skill: 1.01, pace: 0.959, offset: 17, color: '#78909c', type: 'KANCIL', trait: 'steady' },
];

/** Rubber-band: only when the gap to the leader passes 3 s, and only +/-5%. */
export const RUBBER_GAP_S = 3;
export const RUBBER_MAX = 0.05;

/** Collision: two circles per car (front + rear), soft push-apart only. */
export const COLLIDE_R = 11;
export const COLLIDE_OFFSET = 10;

/** Skid marks appear only when slipping sideways above this and faster than this. */
export const SKID_SLIP = 26;
export const SKID_SPEED = 80;
export const SKID_MAX = 200;
export const SKID_FADE = 2;

export const PALETTE = {
  grass: '#4a7c3a',
  grassDark: '#3e6b31',
  grassLight: '#55853f',
  asphalt: '#3b3e44',
  asphaltEdge: '#232529',
  lineWhite: '#f2f2ea',
  lineYellow: '#f7c948',
  curbRed: '#d32f2f',
  curbWhite: '#f5f5f5',
  volcanoRock: '#6b6f78',
  volcanoDark: '#4c4f57',
  smoke: '#e8e8e8',
  sand: '#c9a86a',
  water: '#3f8fbf',
  hudPanel: 'rgba(12,16,22,0.72)',
  hudText: '#f5f5f0',
  hudAccent: '#ffb300',
  hudMuted: '#b9bec7',
  standRed: '#d32f2f',
  standWhite: '#f5f5f5',
  standBlue: '#1976d2',
  roofDark: '#3a3a3a',
};
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'nusantara-turbo-gp.best';
