// The world of Dead Man's Chart: a seeded sea, its ports, islands, reefs and
// buried treasure, the player's brig, enemy sloops, wind, trade, cannon fire
// and the chart fog that only lifts where the player has sailed.
//
// The simulation runs in fixed STEP slices. `step(dt, ctl)` takes one control
// frame: { turn (-1..1), sail (0..3, -1 means "leave it"), fire, aim {x,y}
// in world coordinates, interact (E pressed), dockedUI handled by the caller }.
// It returns a bitmask of events; the caller turns those into sounds and
// toasts. Nothing here touches the DOM or the canvas, so the same code runs
// live play and the deterministic screenshot scenes.
import {
  BALL_SPEED, CANNON_COOLDOWN, CANNON_DAMAGE, CANNON_RANGE, CARGO_CAP,
  DIG_SECONDS, ENEMY_HULL, GOODS, PORT_NAMES, REPAIR_AMOUNT, REPAIR_COST,
  RUM_EVERY_SECONDS, START_CREW, START_GOLD, START_HULL, START_MORALE,
  STEP, WIN_GOLD, WORLD,
} from './config.js';
import { angleDiff, clamp, createRandom, dist2, pick, range } from './random.js';

export const EVENT_FIRE = 1 << 0;
export const EVENT_HIT = 1 << 1;
export const EVENT_SPLASH = 1 << 2;
export const EVENT_ENEMY_SUNK = 1 << 3;
export const EVENT_TREASURE = 1 << 4;
export const EVENT_DOCK = 1 << 5;
export const EVENT_TRADE = 1 << 6;
export const EVENT_WIN = 1 << 7;
export const EVENT_OVER = 1 << 8;
export const EVENT_HULL_HIT = 1 << 9;
export const EVENT_SPAWN = 1 << 10;
export const EVENT_MUTINY = 1 << 11;
export const EVENT_REEF = 1 << 12;

// The chart is a coarse grid over the world; a cell is revealed when the
// player sails within REVEAL_RADIUS of it. Unexplored cells are drawn as
// blank parchment, so the map genuinely fills in as you sail.
export const CHART_CELL = 100;
export const CHART_COLS = WORLD.width / CHART_CELL;
export const CHART_ROWS = WORLD.height / CHART_CELL;
const REVEAL_RADIUS = 300;

const ISLAND_COUNT = 9;
const REEF_COUNT = 14;
const TREASURE_COUNT = 3;
const MAX_ENEMIES = 2;
const ENEMY_SPAWN_EVERY = 26;
const ENEMY_FIRE_RANGE = 360;
const ENEMY_FIRE_COOLDOWN = 2.6;

function makeIslands(rng) {
  const islands = [];
  let guard = 0;
  while (islands.length < ISLAND_COUNT && guard < 400) {
    guard += 1;
    const x = range(rng, 350, WORLD.width - 350);
    const y = range(rng, 350, WORLD.height - 350);
    const r = range(rng, 110, 230);
    // Keep islands apart and away from the middle of the spawn area.
    if (islands.some((o) => dist2(x, y, o.x, o.y) < (r + o.r + 260) ** 2)) continue;
    if (dist2(x, y, 700, 1500) < 500 * 500) continue;
    islands.push({ x, y, r, palms: Math.floor(range(rng, 2, 6)), seed: rng() });
  }
  return islands;
}

function makePorts(rng, islands) {
  // One port per chosen island, on its shore, facing open water.
  const picked = [...islands].sort(() => rng() - 0.5).slice(0, 4);
  return picked.map((island, index) => {
    const a = rng() * Math.PI * 2;
    const x = island.x + Math.cos(a) * (island.r + 26);
    const y = island.y + Math.sin(a) * (island.r + 26);
    const prices = {};
    for (const good of GOODS) prices[good.key] = Math.round(good.base * range(rng, 0.65, 1.45));
    return {
      name: PORT_NAMES[index],
      x: clamp(x, 120, WORLD.width - 120),
      y: clamp(y, 120, WORLD.height - 120),
      island,
      prices,
    };
  });
}

function makeReefs(rng, islands) {
  const reefs = [];
  let guard = 0;
  while (reefs.length < REEF_COUNT && guard < 300) {
    guard += 1;
    const x = range(rng, 200, WORLD.width - 200);
    const y = range(rng, 200, WORLD.height - 200);
    const r = range(rng, 26, 60);
    if (islands.some((o) => dist2(x, y, o.x, o.y) < (r + o.r + 60) ** 2)) continue;
    reefs.push({ x, y, r });
  }
  return reefs;
}

function makeTreasures(rng, islands) {
  const spots = [];
  let guard = 0;
  while (spots.length < TREASURE_COUNT && guard < 300) {
    guard += 1;
    const x = range(rng, 300, WORLD.width - 300);
    const y = range(rng, 300, WORLD.height - 300);
    const r = 46;
    // Treasure hides on a small beach island or a bare sandbar, never on a port.
    const onIsland = islands.some((o) => dist2(x, y, o.x, o.y) < (o.r - 10) ** 2);
    const nearIsland = islands.some((o) => dist2(x, y, o.x, o.y) < (o.r + 130) ** 2);
    if (!onIsland && !nearIsland) continue;
    if (spots.some((o) => dist2(x, y, o.x, o.y) < 700 * 700)) continue;
    spots.push({ x, y, r, gold: 120 + Math.floor(rng() * 90), found: false, guardSpawned: false });
  }
  return spots;
}

export function createWorld(seed) {
  const rng = createRandom(seed);
  const state = {
    seed,
    time: 0,
    over: false,
    won: false,
    overReason: '',
    screen: 'title',
    player: {
      x: 700, y: 1500, heading: -Math.PI / 2, sail: 1, speed: 0,
      hull: START_HULL, gold: START_GOLD, crew: START_CREW, morale: START_MORALE,
      cannons: 4, fireCooldown: 0, reefCooldown: 0, invulnerable: 0,
    },
    cargo: { rum: 3, sugar: 0, timber: 2, spice: 0, silk: 0 },
    wind: { angle: rng() * Math.PI * 2, strength: range(rng, 0.6, 1) },
    islands: [],
    ports: [],
    reefs: [],
    treasures: [],
    enemies: [],
    balls: [],
    particles: [],
    wake: [],
    explored: new Uint8Array(CHART_COLS * CHART_ROWS),
    spawnTimer: 14,
    rumTimer: RUM_EVERY_SECONDS,
    lastWake: 0,
    particleRng: createRandom((seed ^ 0x9e3779b9) | 0),
    dig: null, // { treasure, t } while digging
    docked: null, // port object while docked
    tradeSel: 0,
    messages: [], // { text, t } toasts, newest first
    shake: 0,
    aim: null, // { x, y } world point the mouse aims at
    shotsFired: 0,
    enemiesSunk: 0,
    treasuresFound: 0,
    tradesMade: 0,
  };
  state.islands = makeIslands(rng);
  state.ports = makePorts(rng, state.islands);
  state.reefs = makeReefs(rng, state.islands);
  state.treasures = makeTreasures(rng, state.islands);
  // The step closure reads world.state / world.rng live, so resetWorld (which
  // swaps in a fresh state) keeps steering the same object.
  const world = {
    state,
    rng,
    step: (dt, ctl) => stepWorld(world.state, world.rng, dt, ctl),
  };
  return world;
}

export function cargoUsed(state) {
  let used = state.player.cannons;
  for (const good of GOODS) used += state.cargo[good.key] || 0;
  return used;
}

export function buyPrice(port, good) {
  return port.prices[good.key];
}

export function sellPrice(port, good) {
  return Math.max(1, Math.floor(port.prices[good.key] * 0.85));
}

export function nearestPort(state, maxDist) {
  let best = null;
  let bestD = maxDist * maxDist;
  for (const port of state.ports) {
    const d = dist2(state.player.x, state.player.y, port.x, port.y);
    if (d < bestD) { bestD = d; best = port; }
  }
  return best;
}

export function nearestTreasure(state, maxDist) {
  let best = null;
  let bestD = maxDist * maxDist;
  for (const t of state.treasures) {
    if (t.found) continue;
    const d = dist2(state.player.x, state.player.y, t.x, t.y);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

function revealAround(state) {
  const p = state.player;
  const col = Math.floor(p.x / CHART_CELL);
  const row = Math.floor(p.y / CHART_CELL);
  const reach = Math.ceil(REVEAL_RADIUS / CHART_CELL);
  for (let r = row - reach; r <= row + reach; r += 1) {
    for (let c = col - reach; c <= col + reach; c += 1) {
      if (c < 0 || r < 0 || c >= CHART_COLS || r >= CHART_ROWS) continue;
      const cx = (c + 0.5) * CHART_CELL;
      const cy = (r + 0.5) * CHART_CELL;
      if (dist2(p.x, p.y, cx, cy) < REVEAL_RADIUS * REVEAL_RADIUS) {
        state.explored[r * CHART_COLS + c] = 1;
      }
    }
  }
}

function toast(state, text) {
  state.messages.unshift({ text, t: 4 });
  if (state.messages.length > 4) state.messages.length = 4;
}

function addParticles(state, kind, x, y, count, speed, life) {
  const rng = state.particleRng;
  for (let i = 0; i < count; i += 1) {
    const a = rng() * Math.PI * 2;
    const v = speed * (0.4 + rng() * 0.6);
    state.particles.push({ kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + rng() * 0.4), maxLife: life });
  }
  if (state.particles.length > 320) state.particles.splice(0, state.particles.length - 320);
}

function fireBall(state, from, angle, enemyBall) {
  state.balls.push({
    x: from.x, y: from.y,
    vx: Math.cos(angle) * BALL_SPEED, vy: Math.sin(angle) * BALL_SPEED,
    travelled: 0, enemy: enemyBall,
  });
}

function playerFire(state) {
  const p = state.player;
  if (p.fireCooldown > 0 || state.docked) return 0;
  const aim = state.aim ?? { x: p.x + Math.cos(p.heading) * 300, y: p.y + Math.sin(p.heading) * 300 };
  const base = Math.atan2(aim.y - p.y, aim.x - p.x);
  // A three-gun broadside, spread a little so it feels like a volley.
  for (const off of [-0.09, 0, 0.09]) {
    fireBall(state, { x: p.x + Math.cos(base) * 26, y: p.y + Math.sin(base) * 26 }, base + off, false);
  }
  p.fireCooldown = CANNON_COOLDOWN;
  state.shake = Math.max(state.shake, 7);
  state.shotsFired += 1;
  addParticles(state, 'smoke', p.x + Math.cos(base) * 30, p.y + Math.sin(base) * 30, 6, 26, 1.1);
  return EVENT_FIRE;
}

function spawnEnemy(state, rng, nearTreasure) {
  const p = state.player;
  let x;
  let y;
  if (nearTreasure) {
    x = nearTreasure.x + range(rng, -260, 260);
    y = nearTreasure.y + range(rng, -260, 260);
  } else {
    const a = rng() * Math.PI * 2;
    x = clamp(p.x + Math.cos(a) * 760, 80, WORLD.width - 80);
    y = clamp(p.y + Math.sin(a) * 760, 80, WORLD.height - 80);
  }
  state.enemies.push({
    x, y, heading: rng() * Math.PI * 2, hull: ENEMY_HULL,
    fireCooldown: range(rng, 1, 2.5), speed: 0, flash: 0,
  });
  toast(state, 'Enemy sloop on the horizon!');
  return EVENT_SPAWN;
}

function windFactor(state) {
  // Downwind is fast, beating into the wind is a slow crawl: you have to
  // tack, which is the sailing heart of the game.
  const rel = Math.cos(state.player.heading - state.wind.angle);
  return 0.3 + 0.7 * Math.max(0, rel);
}

function stepWorld(state, rng, dt, ctl) {
  let events = 0;
  const p = state.player;
  if (state.over) return events;
  state.time += dt;
  p.fireCooldown = Math.max(0, p.fireCooldown - dt);
  p.reefCooldown = Math.max(0, p.reefCooldown - dt);
  p.invulnerable = Math.max(0, p.invulnerable - dt);
  state.shake = Math.max(0, state.shake - dt * 22);
  for (const m of state.messages) m.t -= dt;
  state.messages = state.messages.filter((m) => m.t > 0);

  // Wind drifts slowly, strength breathes.
  state.wind.angle += (rng() - 0.5) * 0.05 * dt;
  state.wind.strength = clamp(state.wind.strength + (rng() - 0.5) * 0.06 * dt, 0.45, 1.15);

  if (state.docked) {
    // At anchor: the ship sits still, the crew rests, morale recovers a touch.
    p.speed = 0;
    p.morale = clamp(p.morale + 1.2 * dt, 0, 100);
  } else {
    if (ctl.sail >= 0) p.sail = clamp(ctl.sail, 0, 3);
    const cargoPenalty = 1 - 0.022 * cargoUsed(state);
    const target = p.sail * 62 * windFactor(state) * state.wind.strength * cargoPenalty;
    p.speed += (target - p.speed) * Math.min(1, dt * 1.4);
    const turnRate = 1.15 * (0.35 + 0.65 * Math.min(1, Math.abs(p.speed) / 90));
    p.heading += (ctl.turn || 0) * turnRate * dt;
    p.x += Math.cos(p.heading) * p.speed * dt;
    p.y += Math.sin(p.heading) * p.speed * dt;
    p.x = clamp(p.x, 40, WORLD.width - 40);
    p.y = clamp(p.y, 40, WORLD.height - 40);
    // Wake trail behind the stern while under way.
    if (Math.abs(p.speed) > 12 && state.time - (state.lastWake || 0) > 0.09) {
      state.lastWake = state.time;
      state.wake.push({ x: p.x - Math.cos(p.heading) * 34, y: p.y - Math.sin(p.heading) * 34, t: 1.6 });
      if (state.wake.length > 90) state.wake.shift();
    }
    // Islands are solid: bump off them, hard, and take damage if you ram.
    for (const island of state.islands) {
      const d2 = dist2(p.x, p.y, island.x, island.y);
      const min = island.r + 16;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 1;
        const nx = (p.x - island.x) / d;
        const ny = (p.y - island.y) / d;
        p.x = island.x + nx * min;
        p.y = island.y + ny * min;
        if (Math.abs(p.speed) > 60 && p.invulnerable <= 0) {
          p.hull -= 8;
          p.invulnerable = 1;
          state.shake = Math.max(state.shake, 9);
          toast(state, 'Ran aground! Hull -8');
          events |= EVENT_HULL_HIT;
        }
        p.speed *= 0.4;
      }
    }
    // Reefs scrape the hull.
    for (const reef of state.reefs) {
      const d2 = dist2(p.x, p.y, reef.x, reef.y);
      const min = reef.r + 14;
      if (d2 < min * min && p.reefCooldown <= 0) {
        p.hull -= 5;
        p.reefCooldown = 1.5;
        state.shake = Math.max(state.shake, 6);
        toast(state, 'Reef! Hull -5');
        events |= EVENT_REEF;
        addParticles(state, 'splash', p.x, p.y, 8, 60, 0.7);
      }
    }
    if (ctl.fire) events |= playerFire(state);
  }

  // Digging: stand on the X and hold still for DIG_SECONDS.
  if (state.dig) {
    const t = state.dig.treasure;
    if (dist2(p.x, p.y, t.x, t.y) > 90 * 90 || state.docked) {
      state.dig = null;
    } else {
      state.dig.t += dt;
      if (state.dig.t >= DIG_SECONDS) {
        t.found = true;
        p.gold += t.gold;
        state.treasuresFound += 1;
        state.dig = null;
        toast(state, `Dug up ${t.gold} gold!`);
        addParticles(state, 'gold', t.x, t.y, 14, 70, 1.0);
        events |= EVENT_TREASURE;
        if (p.gold >= WIN_GOLD) {
          state.over = true;
          state.won = true;
          state.overReason = 'Pirate Legend';
          events |= EVENT_WIN | EVENT_OVER;
        }
      }
    }
  }

  // Rum and morale: the crew drinks on a timer; no rum, morale falls.
  state.rumTimer -= dt;
  if (state.rumTimer <= 0) {
    state.rumTimer = RUM_EVERY_SECONDS;
    const need = Math.max(1, Math.round(p.crew / 4));
    if ((state.cargo.rum || 0) >= need) {
      state.cargo.rum -= need;
    } else {
      p.morale = clamp(p.morale - 9, 0, 100);
      toast(state, 'No rum! Morale falling');
    }
    p.morale = clamp(p.morale - 1, 0, 100);
  }
  if (p.morale <= 0 && !state.over) {
    state.over = true;
    state.overReason = 'Mutiny — the crew threw you overboard';
    events |= EVENT_MUTINY | EVENT_OVER;
  }
  if (p.hull <= 0 && !state.over) {
    p.hull = 0;
    state.over = true;
    state.overReason = 'Your ship went down';
    events |= EVENT_OVER;
  }

  // Enemy sloops: spawn on a timer, chase, and fire when close.
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0 && state.enemies.length < MAX_ENEMIES && !state.docked) {
    state.spawnTimer = ENEMY_SPAWN_EVERY;
    events |= spawnEnemy(state, rng, null);
  }
  for (const e of state.enemies) {
    e.flash = Math.max(0, e.flash - dt);
    e.fireCooldown -= dt;
    const d = Math.sqrt(dist2(e.x, e.y, p.x, p.y));
    const want = Math.atan2(p.y - e.y, p.x - e.x);
    // Close to firing range, then hold off and shoot.
    const desired = d > 300 ? want : want + Math.PI / 2.4;
    e.heading += clamp(angleDiff(e.heading, desired), -1.3 * dt, 1.3 * dt);
    const espeed = d > 300 ? 78 : 46;
    e.speed += (espeed - e.speed) * Math.min(1, dt);
    e.x += Math.cos(e.heading) * e.speed * dt;
    e.y += Math.sin(e.heading) * e.speed * dt;
    e.x = clamp(e.x, 40, WORLD.width - 40);
    e.y = clamp(e.y, 40, WORLD.height - 40);
    if (d < ENEMY_FIRE_RANGE && e.fireCooldown <= 0 && !state.docked && !state.over) {
      e.fireCooldown = ENEMY_FIRE_COOLDOWN + rng() * 0.8;
      const spread = (rng() - 0.5) * 0.22;
      fireBall(state, { x: e.x, y: e.y }, want + spread, true);
      e.flash = 0.25;
      events |= EVENT_FIRE;
    }
  }

  // Cannonballs fly, hit ships, or splash into the sea.
  for (const ball of state.balls) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.travelled += BALL_SPEED * dt;
    ball.dead = ball.travelled > CANNON_RANGE + 60
      || ball.x < 0 || ball.y < 0 || ball.x > WORLD.width || ball.y > WORLD.height;
    if (ball.dead) continue;
    if (!ball.enemy) {
      for (const e of state.enemies) {
        if (dist2(ball.x, ball.y, e.x, e.y) < 34 * 34) {
          ball.dead = true;
          e.hull -= CANNON_DAMAGE;
          e.flash = 0.3;
          addParticles(state, 'smoke', ball.x, ball.y, 7, 40, 0.9);
          addParticles(state, 'splash', ball.x, ball.y, 5, 50, 0.6);
          events |= EVENT_HIT;
          if (e.hull <= 0) {
            e.sunk = true;
            const prize = 25 + Math.floor(rng() * 20);
            p.gold += prize;
            state.enemiesSunk += 1;
            toast(state, `Sloop sunk! Plundered ${prize} gold`);
            addParticles(state, 'smoke', e.x, e.y, 18, 60, 1.6);
            events |= EVENT_ENEMY_SUNK;
            if (p.gold >= WIN_GOLD && !state.over) {
              state.over = true;
              state.won = true;
              state.overReason = 'Pirate Legend';
              events |= EVENT_WIN | EVENT_OVER;
            }
          }
          break;
        }
      }
    } else if (dist2(ball.x, ball.y, p.x, p.y) < 30 * 30) {
      ball.dead = true;
      p.hull -= 6;
      state.shake = Math.max(state.shake, 8);
      addParticles(state, 'splash', ball.x, ball.y, 8, 60, 0.7);
      toast(state, 'Hit! Hull -6');
      events |= EVENT_HULL_HIT;
      if (p.hull <= 0 && !state.over) {
        p.hull = 0;
        state.over = true;
        state.overReason = 'Your ship went down';
        events |= EVENT_OVER;
      }
    }
  }
  state.balls = state.balls.filter((b) => !b.dead);
  state.enemies = state.enemies.filter((e) => !e.sunk);

  // Particles and wake fade.
  for (const pt of state.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 0.98;
    pt.vy *= 0.98;
    pt.life -= dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  for (const w of state.wake) w.t -= dt;
  state.wake = state.wake.filter((w) => w.t > 0);

  // Splashes where a ball's range ends over water.
  for (const ball of state.balls) {
    if (ball.travelled > CANNON_RANGE - 4 && !ball.splashed) {
      ball.splashed = true;
      addParticles(state, 'splash', ball.x, ball.y, 4, 40, 0.5);
      events |= EVENT_SPLASH;
    }
  }

  revealAround(state);
  return events;
}

// --- Player actions the UI (or a screenshot scene) calls --------------------

/** Press E near a port to dock, near treasure to dig, or while docked to leave. */
export function interact(state, rng) {
  if (state.over) return 0;
  if (state.docked) {
    state.docked = null;
    return 0;
  }
  if (state.dig) return 0;
  const port = nearestPort(state, 130);
  if (port) {
    state.docked = port;
    state.tradeSel = 0;
    state.player.speed = 0;
    return EVENT_DOCK;
  }
  const treasure = nearestTreasure(state, 95);
  if (treasure) {
    state.dig = { treasure, t: 0 };
    if (!treasure.guardSpawned) {
      treasure.guardSpawned = true;
      return spawnEnemy(state, rng, treasure);
    }
    return 0;
  }
  return 0;
}

/** Buy one unit of the selected good at the docked port. */
export function tradeBuy(state) {
  const port = state.docked;
  if (!port) return 0;
  const good = GOODS[state.tradeSel];
  const price = buyPrice(port, good);
  if (state.player.gold < price) return 0;
  if (cargoUsed(state) >= CARGO_CAP) return 0;
  state.player.gold -= price;
  state.cargo[good.key] = (state.cargo[good.key] || 0) + 1;
  state.tradesMade += 1;
  return EVENT_TRADE;
}

/** Sell one unit of the selected good at the docked port. */
export function tradeSell(state) {
  const port = state.docked;
  if (!port) return 0;
  const good = GOODS[state.tradeSel];
  if ((state.cargo[good.key] || 0) <= 0) return 0;
  state.cargo[good.key] -= 1;
  state.player.gold += sellPrice(port, good);
  state.tradesMade += 1;
  return EVENT_TRADE;
}

/** Patch the hull at the docked port. */
export function tradeRepair(state) {
  const port = state.docked;
  if (!port) return 0;
  if (state.player.gold < REPAIR_COST || state.player.hull >= START_HULL) return 0;
  state.player.gold -= REPAIR_COST;
  state.player.hull = Math.min(START_HULL, state.player.hull + REPAIR_AMOUNT);
  state.tradesMade += 1;
  return EVENT_TRADE;
}

/** Reset a world to a fresh game with the same seed. */
export function resetWorld(world) {
  const fresh = createWorld(world.state.seed);
  world.state = fresh.state;
  world.rng = fresh.rng;
}
