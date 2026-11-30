// Keyboard and mouse input. Keys are read every frame; one-shot actions
// (E, M, P, Space, clicks) are queued and taken by the main loop, so a quick
// tap is never lost between frames.
import { VIEW } from './config.js';

export const ACTION_CONFIRM = 1 << 0; // Enter / Space / click to start
export const ACTION_PAUSE = 1 << 1; // P or Escape
export const ACTION_MAP = 1 << 2; // M: chart overlay
export const ACTION_INTERACT = 1 << 3; // E: dock / dig / leave
export const ACTION_FIRE = 1 << 4; // Space or mouse click while playing
export const ACTION_BUY = 1 << 5; // B in the trade panel
export const ACTION_SELL = 1 << 6; // N in the trade panel
export const ACTION_REPAIR = 1 << 7; // R in the trade panel
export const ACTION_UP = 1 << 8; // Up arrow in the trade panel
export const ACTION_DOWN = 1 << 9; // Down arrow in the trade panel

export function createInput(canvas) {
  const keys = new Set();
  let queued = 0;
  let mouse = { x: VIEW.width / 2, y: VIEW.height / 2, down: false, movedAt: 0 };
  let clicked = false;

  function keyAction(code) {
    switch (code) {
      case 'Enter': return ACTION_CONFIRM;
      case 'KeyP': return ACTION_PAUSE;
      case 'Escape': return ACTION_PAUSE;
      case 'KeyM': return ACTION_MAP;
      case 'KeyE': return ACTION_INTERACT;
      case 'Space': return ACTION_FIRE | ACTION_CONFIRM;
      case 'KeyB': return ACTION_BUY;
      case 'KeyN': return ACTION_SELL;
      case 'KeyR': return ACTION_REPAIR;
      case 'ArrowUp': return ACTION_UP;
      case 'ArrowDown': return ACTION_DOWN;
      default: return 0;
    }
  }

  window.addEventListener('keydown', (event) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) queued |= keyAction(event.code);
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  function trackMouse(event) {
    const rect = canvas.getBoundingClientRect();
    mouse = {
      x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
      y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
      down: mouse.down,
      movedAt: performance.now(),
    };
  }
  canvas.addEventListener('mousemove', trackMouse);
  canvas.addEventListener('mousedown', (event) => {
    trackMouse(event);
    mouse.down = true;
    clicked = true;
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });

  return {
    /** -1 left, 0 none, 1 right, from A/D or the arrow keys. */
    turn() {
      const left = keys.has('KeyA') || keys.has('ArrowLeft');
      const right = keys.has('KeyD') || keys.has('ArrowRight');
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    /** Sail change this frame: +1 W/Up, -1 S/Down, 0 none. */
    sailDelta() {
      const up = keys.has('KeyW') || keys.has('ArrowUp');
      const down = keys.has('KeyS') || keys.has('ArrowDown');
      return (up ? 1 : 0) - (down ? 1 : 0);
    },
    /** True while the mouse button (or Space) is held for firing. */
    firing() {
      return mouse.down || keys.has('Space');
    },
    mouse() {
      return mouse;
    },
    /** Take and clear the queued one-shot actions (plus a click as fire). */
    takeActions() {
      const actions = queued | (clicked ? ACTION_FIRE | ACTION_CONFIRM : 0);
      queued = 0;
      clicked = false;
      return actions;
    },
  };
}
