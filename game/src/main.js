// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps, and the renderer paints what is there. The game moves
// between menu, countdown, race and results screens.
//
// ?seed=N fixes the race. ?shot=cover|corner|action|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, CAR_TYPE_KEYS, SKID_SLIP, SKID_SPEED, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { createInput } from './input.js';
import { createCamera, drawWorld, updateCamera } from './render.js';
import { drawScreen, handleClick, SCREEN_COUNTDOWN, SCREEN_MENU, SCREEN_RACE, SCREEN_RESULTS } from './hud.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');
const world = createWorld(createRandom(seed), 'KOMODO');
const camera = createCamera();
const audio = createAudio();
// Debug handle for playtesting (read-only state, no gameplay effect).
window.__game = { world, camera };

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off: the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  camera.mode = scene.camMode;
  const player = world.playerCar();
  if (scene.camMode === 'overview') {
    camera.x = 960;
    camera.y = 540;
  } else {
    // Snap the follow camera onto the player: the shot paints a single frame,
    // so the smoothing lerp must already have converged (it moves ~13% a step).
    for (let i = 0; i < 90; i += 1) {
      updateCamera(camera, player, 1 / 60, canvas.width, canvas.height);
    }
  }
  updateCamera(camera, player, 1 / 60, canvas.width, canvas.height);
  let painted = 0;
  function paint() {
    drawWorld(ctx, world.state, { w: canvas.width, h: canvas.height, cam: camera, t: world.state.raceTime });
    drawScreen(ctx, world.state, scene.screen, canvas.width, canvas.height, {
      selectedKey: 'KOMODO', muted: true,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__shotInfo = scene.info;
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_MENU;
  let paused = false;
  let selectedKey = 'KOMODO';
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    world.reset(selectedKey);
    world.startRace();
    screen = SCREEN_COUNTDOWN;
    accumulator = 0;
    audio.start();
    announce('Balapan dimulai. 3, 2, 1, GO!');
  }

  function handleClicks() {
    const click = input.takeClick();
    if (!click) return;
    const action = handleClick(screen, click.x, click.y, canvas.width, canvas.height, selectedKey, audio.isMuted());
    if (!action) return;
    if (action === 'mute') {
      audio.toggleMute();
      return;
    }
    if (action.startsWith('select:')) {
      selectedKey = action.slice(7);
      return;
    }
    if (action.startsWith('start:')) {
      selectedKey = action.slice(6);
      audio.start();
      startRace();
      return;
    }
    if (action === 'again') {
      world.reset(selectedKey);
      screen = SCREEN_MENU;
      announce('Pilih mobilmu.');
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & 1) {
      if (screen === SCREEN_MENU) {
        audio.start();
        startRace();
      } else if (screen === SCREEN_RESULTS) {
        world.reset(selectedKey);
        screen = SCREEN_MENU;
      }
    }
    if (actions & 2) {
      if (screen === SCREEN_RACE) paused = !paused;
    }
    if (actions & 4) audio.toggleMute();
    if (actions & 8) selectedKey = CAR_TYPE_KEYS[0];
    if (actions & 16) selectedKey = CAR_TYPE_KEYS[1];
    if (actions & 32) selectedKey = CAR_TYPE_KEYS[2];
  }

  function step() {
    if (screen === SCREEN_COUNTDOWN) {
      const before = world.state.phase;
      world.step(STEP, { throttle: 0, brake: 0, steer: 0, handbrake: false });
      if (world.state.phase === 'racing' && before === 'countdown') screen = SCREEN_RACE;
      return;
    }
    if (screen !== SCREEN_RACE || paused) return;
    const drive = input.drive();
    const events = world.step(STEP, drive);
    const player = world.playerCar();
    audio.update(player.speed, drive.throttle, player.slipSpeed > SKID_SLIP && player.speed > SKID_SPEED);
    if (world.state.phase === 'finished') {
      screen = SCREEN_RESULTS;
      if (!best || player.finishTime < best) {
        best = player.finishTime;
        saveBest(best);
      }
      announce(`Finis ${player.position} dari 6, waktu ${player.finishTime.toFixed(2)} detik.`);
    }
    void events;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleClicks();
    handleActions();
    while (accumulator >= STEP) {
      step();
      accumulator -= STEP;
    }
    const player = world.playerCar();
    updateCamera(camera, player, 1 / 60, canvas.width, canvas.height);
    drawWorld(ctx, world.state, { w: canvas.width, h: canvas.height, cam: camera, t: world.state.raceTime });
    if (paused && screen === SCREEN_RACE) {
      drawScreen(ctx, world.state, SCREEN_RACE, canvas.width, canvas.height, { selectedKey, muted: audio.isMuted() });
      ctx.fillStyle = 'rgba(10,14,20,0.55)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 48px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('JEDA — tekan P untuk lanjut', canvas.width / 2, canvas.height / 2);
      ctx.textAlign = 'left';
    } else {
      drawScreen(ctx, world.state, screen, canvas.width, canvas.height, { selectedKey, muted: audio.isMuted() });
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_RACE) paused = true;
  });

  announce('Nusantara Turbo GP. Pilih mobil, tekan Spasi atau klik MULAI.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
