// The screenshot scenes behind ?shot=1..4 (with &seed=N). Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by a tiny autopilot, so the frame is what a short game really looks like
// and the same seed always gives the same frame.
//
//   1 cover    — full sail on surveyed sea, crew & cargo panel, an enemy
//                sloop on the horizon, cannon arc on the water.
//   2 trade    — docked at a port, the trade table open.
//   3 treasure — digging on the X, chart half revealed, a guard sloop closing.
//   4 combat   — broadside duel at close range, splashes and smoke.
import { CANNON_RANGE, STEP } from './config.js';
import { angleDiff, clamp } from './random.js';
import { interact, resetWorld } from './world.js';
import { SCREEN_PLAY } from './render.js';

const SHOT_SEED_DEFAULT = 7;

/** Steer toward a point at full sail, firing at `fireAt` when in range. */
function sailToward(world, target, seconds, fireAt) {
  const state = world.state;
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (state.over) break;
    const p = state.player;
    const want = Math.atan2(target.y - p.y, target.x - p.x);
    const turn = clamp(angleDiff(p.heading, want) * 2.2, -1, 1);
    const fire = !!fireAt && state.enemies.some((e) => {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      return dx * dx + dy * dy < CANNON_RANGE * CANNON_RANGE;
    });
    world.step(STEP, { turn, sail: 3, fire });
  }
}

/** Let the world idle (enemy closes, balls fly) without steering. */
function idle(world, seconds, fire) {
  const state = world.state;
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (state.over) break;
    world.step(STEP, { turn: 0, sail: state.player.sail, fire: !!fire });
  }
}

function placeEnemy(state, x, y, heading) {
  const enemy = { x, y, heading, hull: 42, fireCooldown: 1.5, speed: 0, flash: 0 };
  state.enemies.push(enemy);
  return enemy;
}

function cover(world) {
  resetWorld(world);
  const state = world.state;
  state.player.gold = 180;
  state.cargo.rum = 5;
  state.cargo.sugar = 3;
  state.cargo.timber = 2;
  state.player.morale = 88;
  // Run before the wind so the brig is really moving and the wake shows.
  const p0 = state.player;
  const wx = Math.cos(state.wind.angle);
  const wy = Math.sin(state.wind.angle);
  const target = {
    x: Math.min(3600, Math.max(400, p0.x + wx * 900)),
    y: Math.min(2600, Math.max(400, p0.y + wy * 900)),
  };
  sailToward(world, target, 11, false);
  const p = state.player;
  // An enemy sloop on the horizon, off the starboard bow, clear of the HUD.
  const enemy = placeEnemy(state, p.x + 400, p.y - 60, Math.PI * 0.8);
  state.aim = { x: enemy.x, y: enemy.y };
  // One broadside, then a breath, so smoke and the arc are both in frame.
  world.step(STEP, { turn: 0, sail: 3, fire: true });
  idle(world, 0.9, false);
  return { screen: SCREEN_PLAY, showArc: true };
}

function trade(world) {
  resetWorld(world);
  const state = world.state;
  const port = state.ports[0];
  state.player.x = port.x + 70;
  state.player.y = port.y + 40;
  state.player.heading = Math.atan2(port.y - state.player.y, port.x - state.player.x);
  state.player.sail = 0;
  state.player.speed = 0;
  state.player.gold = 240;
  state.cargo.rum = 4;
  state.cargo.sugar = 2;
  state.cargo.spice = 1;
  state.cargo.timber = 3;
  // Sail a short loop first so the chart around the port is surveyed.
  sailToward(world, { x: port.x + 420, y: port.y - 260 }, 6, false);
  sailToward(world, { x: port.x + 70, y: port.y + 40 }, 6, false);
  // Snap alongside the jetty so docking is certain, whatever the wind did.
  state.player.x = port.x + 70;
  state.player.y = port.y + 40;
  state.player.speed = 0;
  state.player.sail = 0;
  interact(state, world.rng);
  state.tradeSel = 4; // Silk, the dearest good: the table's story at a glance.
  idle(world, 0.5, false);
  return { screen: SCREEN_PLAY, showArc: false };
}

function treasure(world) {
  resetWorld(world);
  const state = world.state;
  const spot = state.treasures[0];
  state.player.gold = 320;
  state.cargo.rum = 6;
  state.cargo.silk = 1;
  state.player.morale = 92;
  // Approach the X across open water so the surveyed trail leads to it.
  state.player.x = spot.x - 620;
  state.player.y = spot.y + 260;
  sailToward(world, { x: spot.x - 40, y: spot.y + 20 }, 12, false);
  // Stand on the X so digging is certain, whatever the wind did.
  state.player.x = spot.x - 40;
  state.player.y = spot.y + 20;
  state.player.speed = 0;
  state.player.sail = 0;
  interact(state, world.rng); // Starts digging; the guard sloop spawns.
  idle(world, 1.1, false); // Mid-dig: the progress bar is half full.
  return { screen: SCREEN_PLAY, showArc: false };
}

function combat(world) {
  resetWorld(world);
  const state = world.state;
  state.player.x = 2000;
  state.player.y = 1500;
  state.player.heading = -Math.PI / 3;
  state.player.sail = 2;
  state.player.hull = 78;
  state.player.gold = 210;
  state.cargo.rum = 3;
  state.cargo.spice = 2;
  const enemy = placeEnemy(state, 2260, 1330, Math.PI * 0.7);
  placeEnemy(state, 1450, 1080, -Math.PI * 0.4);
  state.aim = { x: enemy.x, y: enemy.y };
  // Close in without firing, then one broadside: balls mid-flight, smoke
  // hanging, both sloops still afloat for the frame.
  sailToward(world, { x: 2150, y: 1400 }, 2.5, false);
  world.step(STEP, { turn: 0, sail: 2, fire: true });
  idle(world, 0.7, false);
  // Re-aim at where the enemy actually is now that it has moved.
  state.aim = { x: enemy.x, y: enemy.y };
  return { screen: SCREEN_PLAY, showArc: true };
}

const SCENES = { 1: cover, 2: trade, 3: treasure, 4: combat };

/**
 * Set `world` to the named scene and return how the renderer should present
 * it. Unknown names fall back to the cover.
 */
export function stageShot(name, world) {
  const scene = SCENES[name] || cover;
  return scene(world);
}

export { SHOT_SEED_DEFAULT };
