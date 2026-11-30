// Everything the player sees, painted on one canvas in a fixed 1280x720
// logical area. The world is drawn through a camera that follows the
// player's brig; the HUD, the little chart and the trade panel are drawn in
// screen space on top. Unsurveyed chart cells stay blank parchment, so the
// map visibly fills in as you sail.
import {
  CANNON_RANGE, GOODS, PALETTE, VIEW,
  WIN_GOLD, WORLD,
} from './config.js';
import { buyPrice, cargoUsed, CHART_CELL, CHART_COLS, CHART_ROWS, sellPrice } from './world.js';
import { clamp } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const MAP_W = 216;
const MAP_H = 162;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    scale = Math.min(w / VIEW.width, h / VIEW.height);
    offsetX = (w - VIEW.width * scale) / 2;
    offsetY = (h - VIEW.height * scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  function camera(state) {
    const p = state.player;
    const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
    return {
      x: clamp(p.x - VIEW.width / 2 + shakeX, 0, WORLD.width - VIEW.width),
      y: clamp(p.y - VIEW.height / 2 + shakeY, 0, WORLD.height - VIEW.height),
    };
  }

  function drawSea(state, cam) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    g.addColorStop(0, PALETTE.sea);
    g.addColorStop(1, PALETTE.seaDeep);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Slow rolling swell: sine ridges that drift with time, cheap and calm.
    ctx.strokeStyle = 'rgba(42,147,173,0.35)';
    ctx.lineWidth = 2;
    const t = state.time;
    for (let row = 0; row < 9; row += 1) {
      const baseY = ((row * 97 + t * 14) % (VIEW.height + 60)) - 30;
      ctx.beginPath();
      for (let x = -20; x <= VIEW.width + 20; x += 24) {
        const y = baseY + Math.sin((x + cam.x) * 0.012 + row * 1.7 + t * 0.7) * 7;
        if (x === -20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Chart grid on the surveyed sea, faint, like ruled parchment lines.
    ctx.strokeStyle = 'rgba(230,211,163,0.10)';
    ctx.lineWidth = 1;
    const c0 = Math.max(0, Math.floor(cam.x / CHART_CELL));
    const c1 = Math.min(CHART_COLS - 1, Math.floor((cam.x + VIEW.width) / CHART_CELL));
    const r0 = Math.max(0, Math.floor(cam.y / CHART_CELL));
    const r1 = Math.min(CHART_ROWS - 1, Math.floor((cam.y + VIEW.height) / CHART_CELL));
    for (let c = c0; c <= c1; c += 1) {
      const sx = c * CHART_CELL - cam.x;
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, VIEW.height); ctx.stroke();
    }
    for (let r = r0; r <= r1; r += 1) {
      const sy = r * CHART_CELL - cam.y;
      ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(VIEW.width, sy); ctx.stroke();
    }
  }

  function drawIslands(state, cam) {
    for (const island of state.islands) {
      const sx = island.x - cam.x;
      const sy = island.y - cam.y;
      if (sx < -island.r - 40 || sy < -island.r - 40 || sx > VIEW.width + island.r + 40 || sy > VIEW.height + island.r + 40) continue;
      ctx.fillStyle = PALETTE.sand;
      ctx.beginPath(); ctx.arc(sx, sy, island.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7ba05b';
      ctx.beginPath(); ctx.arc(sx - island.r * 0.25, sy - island.r * 0.15, island.r * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8fb573';
      ctx.beginPath(); ctx.arc(sx + island.r * 0.3, sy + island.r * 0.25, island.r * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PALETTE.sandDark;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, island.r - 2, 0, Math.PI * 2); ctx.stroke();
      // Palm trees: a dot and three fronds.
      for (let i = 0; i < island.palms; i += 1) {
        const a = island.seed * 6.28 + i * 2.4;
        const px = sx + Math.cos(a) * island.r * 0.45;
        const py = sy + Math.sin(a) * island.r * 0.45;
        ctx.strokeStyle = PALETTE.palm;
        ctx.lineWidth = 2;
        for (let f = 0; f < 3; f += 1) {
          const fa = a + f * 1.1;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(fa) * 9, py + Math.sin(fa) * 9); ctx.stroke();
        }
        ctx.fillStyle = '#5d3a1a';
        ctx.beginPath(); ctx.arc(px, py, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawReefs(state, cam) {
    for (const reef of state.reefs) {
      const sx = reef.x - cam.x;
      const sy = reef.y - cam.y;
      if (sx < -80 || sy < -80 || sx > VIEW.width + 80 || sy > VIEW.height + 80) continue;
      ctx.fillStyle = 'rgba(90,70,60,0.85)';
      ctx.beginPath();
      for (let i = 0; i < 7; i += 1) {
        const a = (i / 7) * Math.PI * 2;
        const rr = reef.r * (0.7 + ((i * 37) % 10) / 28);
        const px = sx + Math.cos(a) * rr;
        const py = sy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(207,238,242,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, reef.r + 5, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function drawPorts(state, cam) {
    ctx.textAlign = 'center';
    for (const port of state.ports) {
      const sx = port.x - cam.x;
      const sy = port.y - cam.y;
      if (sx < -80 || sy < -80 || sx > VIEW.width + 80 || sy > VIEW.height + 80) continue;
      // Jetty and a cluster of rooftops.
      ctx.strokeStyle = '#8a6b42';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 26, sy + 10); ctx.stroke();
      ctx.fillStyle = '#a4552f';
      ctx.fillRect(sx - 16, sy - 14, 14, 12);
      ctx.fillRect(sx + 2, sy - 10, 12, 10);
      ctx.fillStyle = '#7d3b22';
      ctx.beginPath(); ctx.moveTo(sx - 16, sy - 14); ctx.lineTo(sx - 9, sy - 22); ctx.lineTo(sx - 2, sy - 14); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(sx + 2, sy - 10); ctx.lineTo(sx + 8, sy - 17); ctx.lineTo(sx + 14, sy - 10); ctx.closePath(); ctx.fill();
      // Small anchor mark and name.
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(sx, sy - 30, 4, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx, sy - 26); ctx.lineTo(sx, sy - 16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx - 6, sy - 20); ctx.lineTo(sx + 6, sy - 20); ctx.stroke();
      ctx.font = 'bold 15px Georgia, serif';
      ctx.fillStyle = '#fff8e0';
      ctx.strokeStyle = 'rgba(10,40,55,0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText(port.name, sx, sy + 34);
      ctx.fillText(port.name, sx, sy + 34);
    }
  }

  function drawTreasures(state, cam) {
    ctx.textAlign = 'center';
    for (const t of state.treasures) {
      if (t.found) continue;
      const sx = t.x - cam.x;
      const sy = t.y - cam.y;
      if (sx < -60 || sy < -60 || sx > VIEW.width + 60 || sy > VIEW.height + 60) continue;
      // The red X on the chart, with a dotted ring so it reads at a glance.
      ctx.strokeStyle = PALETTE.red;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(sx - 12, sy - 12); ctx.lineTo(sx + 12, sy + 12);
      ctx.moveTo(sx + 12, sy - 12); ctx.lineTo(sx - 12, sy + 12);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(192,57,43,0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.arc(sx, sy, 26, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 13px Georgia, serif';
      ctx.fillStyle = '#ffe9e6';
      ctx.fillText('X marks the spot', sx, sy + 44);
    }
  }

  function drawShip(x, y, heading, opts) {
    const { masts, sailColor, hullColor, scale, flash } = opts;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(heading);
    ctx.scale(scale, scale);
    // Hull: a long rounded shape with a pointed bow.
    ctx.fillStyle = flash > 0 ? '#e8b04b' : hullColor;
    ctx.beginPath();
    ctx.moveTo(38, 0);
    ctx.quadraticCurveTo(20, -13, -18, -12);
    ctx.quadraticCurveTo(-34, -10, -34, 0);
    ctx.quadraticCurveTo(-34, 10, -18, 12);
    ctx.quadraticCurveTo(20, 13, 38, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,12,6,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-26, -8, 44, 16);
    // Sails: billowing cloth across the beam, one per mast.
    ctx.fillStyle = sailColor;
    const mastXs = masts === 2 ? [14, -14] : [0];
    for (const mx of mastXs) {
      ctx.beginPath();
      ctx.moveTo(mx - 3, -4);
      ctx.quadraticCurveTo(mx, -26, mx + 3, -4);
      ctx.quadraticCurveTo(mx, -12, mx - 3, -4);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(mx - 3, 4);
      ctx.quadraticCurveTo(mx, 26, mx + 3, 4);
      ctx.quadraticCurveTo(mx, 12, mx - 3, 4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a2a18';
      ctx.fillRect(mx - 1.5, -26, 3, 52);
      ctx.fillStyle = sailColor;
    }
    // Stern flag, fluttering.
    ctx.fillStyle = masts === 2 ? PALETTE.red : '#2b2118';
    ctx.beginPath();
    ctx.moveTo(-34, -8); ctx.lineTo(-46, -4); ctx.lineTo(-34, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawWake(state, cam) {
    ctx.strokeStyle = 'rgba(207,238,242,0.4)';
    ctx.lineWidth = 1.5;
    for (const w of state.wake) {
      const sx = w.x - cam.x;
      const sy = w.y - cam.y;
      ctx.globalAlpha = clamp(w.t / 1.6, 0, 1) * 0.5;
      ctx.beginPath(); ctx.arc(sx, sy, 2.5 + (1.6 - w.t) * 3, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawBallsAndParticles(state, cam) {
    for (const ball of state.balls) {
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(ball.x - cam.x, ball.y - cam.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ball.x - cam.x, ball.y - cam.y);
      ctx.lineTo(ball.x - cam.x - ball.vx * 0.03, ball.y - cam.y - ball.vy * 0.03);
      ctx.stroke();
    }
    for (const pt of state.particles) {
      const a = clamp(pt.life / pt.maxLife, 0, 1);
      const sx = pt.x - cam.x;
      const sy = pt.y - cam.y;
      if (pt.kind === 'smoke') {
        ctx.fillStyle = `rgba(220,220,215,${0.55 * a})`;
        ctx.beginPath(); ctx.arc(sx, sy, 6 + (1 - a) * 14, 0, Math.PI * 2); ctx.fill();
      } else if (pt.kind === 'splash') {
        ctx.strokeStyle = `rgba(207,238,242,${0.9 * a})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(sx, sy, 3 + (1 - a) * 10, 0, Math.PI * 2); ctx.stroke();
      } else if (pt.kind === 'gold') {
        ctx.fillStyle = `rgba(242,201,76,${a})`;
        ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Blank parchment over every chart cell the player has not surveyed yet.
  function drawFog(state, cam) {
    ctx.fillStyle = 'rgba(230,211,163,0.96)';
    const c0 = Math.max(0, Math.floor(cam.x / CHART_CELL));
    const c1 = Math.min(CHART_COLS - 1, Math.floor((cam.x + VIEW.width) / CHART_CELL));
    const r0 = Math.max(0, Math.floor(cam.y / CHART_CELL));
    const r1 = Math.min(CHART_ROWS - 1, Math.floor((cam.y + VIEW.height) / CHART_CELL));
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        if (state.explored[r * CHART_COLS + c]) continue;
        const sx = c * CHART_CELL - cam.x;
        const sy = r * CHART_CELL - cam.y;
        ctx.fillRect(sx, sy, CHART_CELL + 1, CHART_CELL + 1);
      }
    }
    // A torn edge where surveyed sea meets blank chart.
    ctx.strokeStyle = 'rgba(120,90,40,0.5)';
    ctx.lineWidth = 2;
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        if (state.explored[r * CHART_COLS + c]) continue;
        const sx = c * CHART_CELL - cam.x;
        const sy = r * CHART_CELL - cam.y;
        if (c + 1 < CHART_COLS && state.explored[r * CHART_COLS + c + 1]) {
          ctx.beginPath(); ctx.moveTo(sx + CHART_CELL, sy); ctx.lineTo(sx + CHART_CELL, sy + CHART_CELL); ctx.stroke();
        }
        if (r + 1 < CHART_ROWS && state.explored[(r + 1) * CHART_COLS + c]) {
          ctx.beginPath(); ctx.moveTo(sx, sy + CHART_CELL); ctx.lineTo(sx + CHART_CELL, sy + CHART_CELL); ctx.stroke();
        }
      }
    }
  }

  function drawCannonArc(state, cam, showArc, aimScreen) {
    if (!showArc || !aimScreen) return;
    const p = state.player;
    const px = p.x - cam.x;
    const py = p.y - cam.y;
    const base = Math.atan2(aimScreen.y - py, aimScreen.x - px);
    ctx.fillStyle = 'rgba(242,201,76,0.16)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, CANNON_RANGE, base - 0.5, base + 0.5);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(242,201,76,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.arc(px, py, CANNON_RANGE, base - 0.5, base + 0.5); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(base - 0.5) * CANNON_RANGE, py + Math.sin(base - 0.5) * CANNON_RANGE);
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(base + 0.5) * CANNON_RANGE, py + Math.sin(base + 0.5) * CANNON_RANGE);
    ctx.stroke();
    ctx.setLineDash([]);
    // Crosshair on the aim point.
    ctx.strokeStyle = '#f2c94c';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(aimScreen.x, aimScreen.y, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(aimScreen.x - 18, aimScreen.y); ctx.lineTo(aimScreen.x - 6, aimScreen.y);
    ctx.moveTo(aimScreen.x + 6, aimScreen.y); ctx.lineTo(aimScreen.x + 18, aimScreen.y);
    ctx.moveTo(aimScreen.x, aimScreen.y - 18); ctx.lineTo(aimScreen.x, aimScreen.y - 6);
    ctx.moveTo(aimScreen.x, aimScreen.y + 6); ctx.lineTo(aimScreen.x, aimScreen.y + 18);
    ctx.stroke();
  }

  function panel(x, y, w, h, alpha) {
    ctx.fillStyle = `rgba(16,34,42,${alpha ?? 0.88})`;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
  }

  function bar(x, y, w, h, frac, color) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  }

  function drawHud(state, showArc, aimScreen) {
    const p = state.player;
    ctx.textAlign = 'left';
    // Top-left: ship's status.
    panel(12, 12, 268, 118, 0.88);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 17px Georgia, serif';
    ctx.fillText('DEAD MAN’S CHART', 24, 36);
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(`Gold  ${p.gold}  /  ${WIN_GOLD}`, 24, 60);
    ctx.fillText('Hull', 24, 84);
    bar(80, 74, 120, 10, p.hull / 100, p.hull > 50 ? PALETTE.ok : PALETTE.danger);
    ctx.fillText(`${Math.round(p.hull)}`, 208, 84);
    ctx.fillText('Morale', 24, 106);
    bar(80, 96, 120, 10, p.morale / 100, PALETTE.gold);
    ctx.fillText(`${Math.round(p.morale)}`, 208, 106);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(`Crew ${p.crew}   •   Cannons ${p.cannons}   •   Sails ${p.sail}/3`, 24, 124);
    // Top-centre: the goal.
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(16,34,42,0.88)';
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.beginPath(); ctx.roundRect(470, 12, 340, 46, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText(`Goal: ${WIN_GOLD} gold to become a Pirate Legend`, 640, 32);
    bar(490, 40, 300, 7, p.gold / WIN_GOLD, PALETTE.gold);
    // Top-right: wind compass.
    panel(1080, 12, 188, 86, 0.88);
    const cx = 1122;
    const cy = 55;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText('N', cx - 4, cy - 30);
    const wa = state.wind.angle;
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx - Math.cos(wa) * 10, cy - Math.sin(wa) * 10);
    ctx.lineTo(cx + Math.cos(wa) * 20, cy + Math.sin(wa) * 20); ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = '14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Wind', 1156, 44);
    ctx.fillText(`${(state.wind.strength * 10).toFixed(1)} kn`, 1156, 64);
    ctx.fillText(`Speed ${(Math.abs(p.speed) * 0.12).toFixed(1)} kn`, 1156, 84);
    // Left: crew and cargo manifest.
    panel(12, 142, 212, 242, 0.88);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText('CREW & CARGO', 24, 166);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    let y = 190;
    ctx.fillText(`Crew: ${p.crew} sailors`, 24, y); y += 22;
    ctx.fillText(`Morale: ${Math.round(p.morale)} / 100`, 24, y); y += 22;
    ctx.fillText(`Hold: ${cargoUsed(state)} / ${20}  (cannons ${p.cannons})`, 24, y); y += 24;
    ctx.strokeStyle = 'rgba(217,192,138,0.4)';
    ctx.beginPath(); ctx.moveTo(24, y - 8); ctx.lineTo(212, y - 8); ctx.stroke();
    for (const good of GOODS) {
      const n = state.cargo[good.key] || 0;
      ctx.fillStyle = n > 0 ? PALETTE.text : PALETTE.muted;
      ctx.fillText(`${good.name}`, 24, y);
      ctx.textAlign = 'right';
      ctx.fillText(`× ${n}`, 212, y);
      ctx.textAlign = 'left';
      y += 22;
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Rum keeps morale up.', 24, y + 4);
    // Bottom-left: controls.
    ctx.fillStyle = 'rgba(16,34,42,0.8)';
    ctx.beginPath(); ctx.roundRect(12, 648, 330, 60, 8); ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('W/S sails  •  A/D steer  •  Click / Space fire', 22, 670);
    ctx.fillText('E dock / dig  •  M chart  •  P pause', 22, 692);
    // Toasts under the goal bar.
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px Georgia, serif';
    state.messages.forEach((m, i) => {
      ctx.globalAlpha = clamp(m.t, 0, 1);
      ctx.fillStyle = '#ffe9a8';
      ctx.strokeStyle = 'rgba(10,40,55,0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText(m.text, 640, 92 + i * 24);
      ctx.fillText(m.text, 640, 92 + i * 24);
    });
    ctx.globalAlpha = 1;
    // Digging progress.
    if (state.dig) {
      const frac = state.dig.t / 2.0;
      ctx.fillStyle = 'rgba(16,34,42,0.9)';
      ctx.beginPath(); ctx.roundRect(540, 620, 200, 34, 8); ctx.fill();
      ctx.fillStyle = PALETTE.gold;
      ctx.font = 'bold 15px Georgia, serif';
      ctx.fillText('Digging for treasure…', 640, 642);
      bar(556, 626, 168, 6, frac, PALETTE.gold);
    }
    drawMinimap(state);
  }

  function drawMinimap(state) {
    const mx = VIEW.width - MAP_W - 12;
    const my = VIEW.height - MAP_H - 30;
    panel(mx - 6, my - 6, MAP_W + 12, MAP_H + 24, 0.9);
    const sx = WORLD.width / MAP_W;
    const sy = WORLD.height / MAP_H;
    ctx.fillStyle = PALETTE.parchment;
    ctx.fillRect(mx, my, MAP_W, MAP_H);
    // Surveyed cells read as sea on the little chart.
    ctx.fillStyle = PALETTE.sea;
    for (let r = 0; r < CHART_ROWS; r += 1) {
      for (let c = 0; c < CHART_COLS; c += 1) {
        if (!state.explored[r * CHART_COLS + c]) continue;
        ctx.fillRect(mx + c * CHART_CELL / sx, my + r * CHART_CELL / sy, CHART_CELL / sx + 1, CHART_CELL / sy + 1);
      }
    }
    for (const island of state.islands) {
      ctx.fillStyle = PALETTE.sand;
      ctx.beginPath(); ctx.arc(mx + island.x / sx, my + island.y / sy, Math.max(3, island.r / sx), 0, Math.PI * 2); ctx.fill();
    }
    for (const port of state.ports) {
      ctx.fillStyle = PALETTE.red;
      ctx.beginPath(); ctx.arc(mx + port.x / sx, my + port.y / sy, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    for (const t of state.treasures) {
      if (t.found) continue;
      const cell = state.explored[Math.floor(t.y / CHART_CELL) * CHART_COLS + Math.floor(t.x / CHART_CELL)];
      if (!cell) continue;
      ctx.strokeStyle = PALETTE.red;
      ctx.lineWidth = 2;
      const tx = mx + t.x / sx;
      const ty = my + t.y / sy;
      ctx.beginPath();
      ctx.moveTo(tx - 4, ty - 4); ctx.lineTo(tx + 4, ty + 4);
      ctx.moveTo(tx + 4, ty - 4); ctx.lineTo(tx - 4, ty + 4);
      ctx.stroke();
    }
    for (const e of state.enemies) {
      ctx.fillStyle = PALETTE.red;
      ctx.beginPath(); ctx.arc(mx + e.x / sx, my + e.y / sy, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(mx + state.player.x / sx, my + state.player.y / sy, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Chart — M for full map', mx, my + MAP_H + 14);
  }

  function drawTrade(state) {
    const port = state.docked;
    if (!port) return;
    ctx.fillStyle = 'rgba(6,20,28,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 620;
    const h = 420;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    ctx.fillStyle = PALETTE.parchment;
    ctx.strokeStyle = '#8a6b42';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText(port.name, VIEW.width / 2, y + 44);
    ctx.font = '15px Georgia, serif';
    ctx.fillStyle = PALETTE.inkSoft;
    ctx.fillText(`Your gold: ${state.player.gold}   •   Hold: ${cargoUsed(state)} / 20`, VIEW.width / 2, y + 70);
    ctx.textAlign = 'left';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillStyle = PALETTE.ink;
    const headY = y + 104;
    ctx.fillText('Good', x + 30, headY);
    ctx.fillText('Buy', x + 220, headY);
    ctx.fillText('Sell', x + 300, headY);
    ctx.fillText('In hold', x + 390, headY);
    ctx.fillText('Best here', x + 490, headY);
    ctx.strokeStyle = 'rgba(90,70,48,0.5)';
    ctx.beginPath(); ctx.moveTo(x + 30, headY + 10); ctx.lineTo(x + w - 30, headY + 10); ctx.stroke();
    let rowY = headY + 38;
    GOODS.forEach((good, i) => {
      if (i === state.tradeSel) {
        ctx.fillStyle = 'rgba(242,201,76,0.45)';
        ctx.beginPath(); ctx.roundRect(x + 18, rowY - 20, w - 36, 28, 6); ctx.fill();
      }
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '16px Georgia, serif';
      ctx.fillText(good.name, x + 30, rowY);
      ctx.fillText(`${buyPrice(port, good)} g`, x + 220, rowY);
      ctx.fillText(`${sellPrice(port, good)} g`, x + 300, rowY);
      ctx.fillText(`× ${state.cargo[good.key] || 0}`, x + 390, rowY);
      const cheapest = Math.min(...state.ports.map((pp) => pp.prices[good.key]));
      ctx.fillStyle = buyPrice(port, good) === cheapest ? '#2e7d4f' : PALETTE.inkSoft;
      ctx.fillText(buyPrice(port, good) === cheapest ? '* cheapest' : '—', x + 490, rowY);
      rowY += 32;
    });
    ctx.font = '15px Georgia, serif';
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(`Repair hull (${state.player.hull}/100):  R  —  ${15} gold`, x + 30, rowY + 8);
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillStyle = PALETTE.inkSoft;
    ctx.fillText('↑↓ choose   •   B buy   •   N sell   •   R repair   •   E leave port', VIEW.width / 2, y + h - 22);
  }

  function drawChartOverlay(state) {
    ctx.fillStyle = 'rgba(6,20,28,0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 980;
    const h = 620;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    ctx.fillStyle = PALETTE.parchment;
    ctx.strokeStyle = '#8a6b42';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('CHART OF THE SEVEN SEAS', VIEW.width / 2, y + 40);
    ctx.font = '14px Georgia, serif';
    ctx.fillStyle = PALETTE.inkSoft;
    ctx.fillText('Only waters you have sailed are drawn — the rest is blank paper.', VIEW.width / 2, y + 62);
    const mx = x + 40;
    const my = y + 80;
    const mw = w - 80;
    const mh = h - 130;
    const sx = WORLD.width / mw;
    const sy = WORLD.height / mh;
    ctx.save();
    ctx.beginPath(); ctx.rect(mx, my, mw, mh); ctx.clip();
    for (let r = 0; r < CHART_ROWS; r += 1) {
      for (let c = 0; c < CHART_COLS; c += 1) {
        if (!state.explored[r * CHART_COLS + c]) continue;
        ctx.fillStyle = '#9fc6cf';
        ctx.fillRect(mx + c * CHART_CELL / sx, my + r * CHART_CELL / sy, CHART_CELL / sx + 1, CHART_CELL / sy + 1);
      }
    }
    for (const island of state.islands) {
      ctx.fillStyle = '#d9c08a';
      ctx.beginPath(); ctx.arc(mx + island.x / sx, my + island.y / sy, Math.max(4, island.r / sx), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a6b42';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    for (const port of state.ports) {
      ctx.fillStyle = PALETTE.red;
      ctx.font = 'bold 15px Georgia, serif';
      ctx.fillText('^ ' + port.name, mx + port.x / sx, my + port.y / sy);
    }
    for (const t of state.treasures) {
      if (t.found) continue;
      const cell = state.explored[Math.floor(t.y / CHART_CELL) * CHART_COLS + Math.floor(t.x / CHART_CELL)];
      if (!cell) continue;
      ctx.strokeStyle = PALETTE.red;
      ctx.lineWidth = 3;
      const tx = mx + t.x / sx;
      const ty = my + t.y / sy;
      ctx.beginPath();
      ctx.moveTo(tx - 8, ty - 8); ctx.lineTo(tx + 8, ty + 8);
      ctx.moveTo(tx + 8, ty - 8); ctx.lineTo(tx - 8, ty + 8);
      ctx.stroke();
    }
    for (const e of state.enemies) {
      ctx.fillStyle = PALETTE.red;
      ctx.beginPath(); ctx.arc(mx + e.x / sx, my + e.y / sy, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(mx + state.player.x / sx, my + state.player.y / sy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = PALETTE.inkSoft;
    ctx.font = '13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('M to close the chart', VIEW.width / 2, y + h - 14);
  }

  function drawTitle(state, best) {
    const t = state.time;
    const cam = { x: 400 + Math.sin(t * 0.05) * 120, y: 1200 };
    drawSea(state, cam);
    ctx.fillStyle = 'rgba(6,25,35,0.45)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 64px Georgia, serif';
    ctx.strokeStyle = 'rgba(10,30,40,0.9)';
    ctx.lineWidth = 6;
    ctx.strokeText('DEAD MAN’S CHART', 640, 190);
    ctx.fillText('DEAD MAN’S CHART', 640, 190);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'italic 22px Georgia, serif';
    ctx.fillText('Chart the blank sea. Trade. Fight. Dig up the gold.', 640, 236);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '17px Georgia, serif';
    const lines = [
      'Sail a two-masted brig across an uncharted sea — the map fills in only where you have been.',
      'Mind the wind: run before it and you fly; beat into it and you crawl.',
      'Buy low in one port, sell high in another. Keep rum aboard, or morale breaks.',
      `Dig up the buried gold and reach ${WIN_GOLD} gold to become a Pirate Legend.`,
    ];
    lines.forEach((line, i) => ctx.fillText(line, 640, 300 + i * 30));
    ctx.font = 'bold 18px Georgia, serif';
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText('W/S sails  •  A/D steer  •  Mouse aim, click / Space to fire', 640, 460);
    ctx.fillText('E dock & dig  •  M chart  •  P pause', 640, 490);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText('Press Enter or click to set sail', 640, 552);
    if (best > 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText(`Best gold so far: ${best}`, 640, 586);
    }
  }

  function drawEnd(state, best) {
    ctx.fillStyle = 'rgba(6,20,28,0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 640;
    const h = 380;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    ctx.fillStyle = PALETTE.parchment;
    ctx.strokeStyle = '#8a6b42';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = state.won ? '#2e7d4f' : PALETTE.red;
    ctx.font = 'bold 40px Georgia, serif';
    ctx.fillText(state.won ? 'PIRATE LEGEND!' : 'THE SEA CLAIMS YOU', VIEW.width / 2, y + 76);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '18px Georgia, serif';
    ctx.fillText(state.overReason, VIEW.width / 2, y + 118);
    ctx.font = '17px Georgia, serif';
    ctx.fillText(`Gold: ${state.player.gold}   •   Sloops sunk: ${state.enemiesSunk}   •   Treasures found: ${state.treasuresFound}`, VIEW.width / 2, y + 158);
    ctx.fillText(`Trades made: ${state.tradesMade}   •   Shots fired: ${state.shotsFired}`, VIEW.width / 2, y + 188);
    if (best > 0) ctx.fillText(`Best gold: ${best}`, VIEW.width / 2, y + 218);
    ctx.fillStyle = PALETTE.inkSoft;
    ctx.font = 'bold 18px Georgia, serif';
    ctx.fillText('Press Enter to sail again', VIEW.width / 2, y + 300);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(6,20,28,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 44px Georgia, serif';
    ctx.fillText('Becalmed — Paused', 640, 330);
    ctx.font = '18px Georgia, serif';
    ctx.fillText('Press P or Enter to sail on', 640, 372);
  }

  function draw(state, screen, best, opts) {
    const { showArc, aimScreen, showChart, docked } = opts || {};
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Letterboxed logical view.
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, offsetX * dpr, offsetY * dpr);
    ctx.fillStyle = '#06222e';
    ctx.fillRect(-offsetX / scale, -offsetY / scale, VIEW.width + (offsetX * 2) / scale, VIEW.height + (offsetY * 2) / scale);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    const cam = camera(state);
    drawSea(state, cam);
    drawIslands(state, cam);
    drawReefs(state, cam);
    drawPorts(state, cam);
    drawTreasures(state, cam);
    drawWake(state, cam);
    // The fog hides uncharted land, but ships and shot are physical things on
    // the horizon: they stay visible above the blank paper.
    drawFog(state, cam);
    // Enemy sloops: single mast, dark red sail, easy to tell from your brig.
    for (const e of state.enemies) {
      drawShip(e.x - cam.x, e.y - cam.y, e.heading, {
        masts: 1, sailColor: PALETTE.enemySail, hullColor: '#3d2b1f', scale: 0.85, flash: e.flash,
      });
    }
    drawShip(state.player.x - cam.x, state.player.y - cam.y, state.player.heading, {
      masts: 2, sailColor: PALETTE.playerSail, hullColor: PALETTE.hullWood, scale: 1, flash: 0,
    });
    drawBallsAndParticles(state, cam);
    if (screen === SCREEN_PLAY) drawCannonArc(state, cam, showArc, aimScreen);
    drawHud(state, showArc, aimScreen);
    if (screen === SCREEN_OVER) drawEnd(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
    if (docked) drawTrade(state);
    if (showChart) drawChartOverlay(state);
  }

  return { draw, resize };
}
