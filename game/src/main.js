// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between title, play, paused
// and game-over screens, with a trade panel at port and a full chart overlay.
//
// ?seed=N fixes the sea. ?shot=1..4 (with &seed=N, default seed 7) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP, VIEW, WORLD } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_DOCK, EVENT_ENEMY_SUNK, EVENT_FIRE, EVENT_HIT, EVENT_HULL_HIT, EVENT_OVER, EVENT_SPLASH, EVENT_TRADE, EVENT_TREASURE, interact, tradeBuy, tradeRepair, tradeSell } from './world.js';
import { ACTION_BUY, ACTION_CONFIRM, ACTION_DOWN, ACTION_FIRE, ACTION_INTERACT, ACTION_MAP, ACTION_PAUSE, ACTION_REPAIR, ACTION_SELL, ACTION_UP, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { SHOT_SEED_DEFAULT, stageShot } from './shots.js';
import { clamp } from './random.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;
/** Seconds between sail steps while W or S is held. */
const SAIL_REPEAT = 0.3;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : (shot ? SHOT_SEED_DEFAULT : Math.floor(Math.random() * 4294967296));

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit.
  }
}

function cameraOf(state) {
  return {
    x: clamp(state.player.x - VIEW.width / 2, 0, WORLD.width - VIEW.width),
    y: clamp(state.player.y - VIEW.height / 2, 0, WORLD.height - VIEW.height),
  };
}

function runShot(name) {
  const scene = stageShot(name, world);
  const state = world.state;
  // Aim point in screen space, for the cannon arc and crosshair.
  let aimScreen = null;
  if (state.aim) {
    const cam = cameraOf(state);
    aimScreen = { x: state.aim.x - cam.x, y: state.aim.y - cam.y };
  }
  let painted = 0;
  function paint() {
    renderer.draw(state, scene.screen, readBest(), {
      showArc: scene.showArc,
      aimScreen,
      showChart: false,
      docked: !!state.docked,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let showChart = false;
  let accumulator = 0;
  let last = performance.now();
  let lastSailChange = 0;
  let sailHeld = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    // A fresh sea each voyage (same seed only when ?seed= was given).
    const freshSeed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
    const fresh = createWorld(createRandom(freshSeed));
    world.state = fresh.state;
    world.rng = fresh.rng;
    showChart = false;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Reach 500 gold to become a Pirate Legend.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.player.gold > best) {
      best = world.state.player.gold;
      saveBest(best);
    }
    announce(`Game over. ${world.state.overReason}. Gold ${world.state.player.gold}. Best ${best}.`);
  }

  function playSounds(events) {
    if (events & EVENT_FIRE) audio.cannon();
    if (events & (EVENT_HIT | EVENT_HULL_HIT)) audio.hit();
    if (events & EVENT_SPLASH) audio.splash();
    if (events & (EVENT_TREASURE | EVENT_ENEMY_SUNK)) audio.coin();
    if (events & EVENT_TRADE) audio.trade();
    if (events & EVENT_DOCK) audio.dock();
  }

  function handleActions(now) {
    const actions = input.takeActions();
    if (actions) audio.unlock();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) startGame();
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_MAP) {
      showChart = !showChart;
      return;
    }
    if (showChart) return;
    const state = world.state;
    if (state.docked) {
      if (actions & ACTION_UP) state.tradeSel = (state.tradeSel + 4) % 5;
      if (actions & ACTION_DOWN) state.tradeSel = (state.tradeSel + 1) % 5;
      if (actions & ACTION_BUY) playSounds(tradeBuy(state));
      if (actions & ACTION_SELL) playSounds(tradeSell(state));
      if (actions & ACTION_REPAIR) playSounds(tradeRepair(state));
    }
    if (actions & ACTION_INTERACT) {
      if (showChart) showChart = false;
      else playSounds(interact(state, world.rng));
    }
    if (actions & ACTION_FIRE) audio.unlock();
  }

  function step() {
    const state = world.state;
    if (screen === SCREEN_TITLE) {
      // The title sea drifts for the backdrop; nothing else advances.
      state.time += STEP;
      return;
    }
    if (screen !== SCREEN_PLAY || showChart || state.docked) {
      // Paused, chart open or docked: the world holds still (trade is calm).
      if (state.docked) {
        const events = world.step(STEP, { turn: 0, sail: -1, fire: false });
        playSounds(events);
        if (events & EVENT_OVER) endGame();
      }
      return;
    }
    // Sail steps while W/S is held, at most one step per SAIL_REPEAT.
    const now = performance.now();
    const delta = input.sailDelta();
    if (delta !== 0 && now - lastSailChange > SAIL_REPEAT * 1000) {
      lastSailChange = now;
      sailHeld = clamp(state.player.sail + delta, 0, 3);
    } else if (delta === 0) {
      sailHeld = state.player.sail;
    }
    const mouse = input.mouse();
    const cam = cameraOf(state);
    state.aim = { x: mouse.x + cam.x, y: mouse.y + cam.y };
    const events = world.step(STEP, {
      turn: input.turn(),
      sail: sailHeld,
      fire: input.firing(),
    });
    playSounds(events);
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions(now);
    while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
      step();
      accumulator -= STEP;
      if (screen === SCREEN_OVER) break;
    }
    if (screen === SCREEN_PAUSED) accumulator = 0;
    const state = world.state;
    const mouse = input.mouse();
    const cam = cameraOf(state);
    const aiming = screen === SCREEN_PLAY && !state.docked && !showChart
      && (now - mouse.movedAt < 4000 || input.firing());
    renderer.draw(state, screen, best, {
      showArc: aiming,
      aimScreen: aiming ? { x: mouse.x, y: mouse.y } : null,
      showChart,
      docked: !!state.docked,
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Dead Man’s Chart. Press Enter or click to set sail.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
