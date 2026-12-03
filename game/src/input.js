// Keyboard + mouse + touch buttons. No game rules here: it only reports what
// the player is pressing, and which screen button was clicked.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let click = null;
  let touchSteer = 0;
  let touchThrottle = false;
  let touchBrake = false;

  const down = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (e.key === ' ' || e.key === 'Enter') actions |= ACTION_CONFIRM;
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') actions |= ACTION_PAUSE;
    if (e.key === 'm' || e.key === 'M') actions |= ACTION_MUTE;
    if (e.key === '1') actions |= 8;
    if (e.key === '2') actions |= 16;
    if (e.key === '3') actions |= 32;
  };
  const up = (e) => {
    keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    click = { x: e.clientX - r.left, y: e.clientY - r.top };
  });

  function has(...names) {
    return names.some((n) => keys.has(n));
  }

  /** Driving input for one step: throttle / brake / steer / handbrake. */
  function drive() {
    const steer = (has('ArrowLeft', 'a') ? -1 : 0) + (has('ArrowRight', 'd') ? 1 : 0) + touchSteer;
    return {
      throttle: has('ArrowUp', 'w') || touchThrottle ? 1 : 0,
      brake: has('ArrowDown', 's') || touchBrake ? 1 : 0,
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake: has(' '),
    };
  }

  function takeActions() {
    const a = actions;
    actions = 0;
    return a;
  }

  function takeClick() {
    const c = click;
    click = null;
    return c;
  }

  function setTouch(steer, throttle, brake) {
    touchSteer = steer;
    touchThrottle = throttle;
    touchBrake = brake;
  }

  return { drive, takeActions, takeClick, setTouch };
}
