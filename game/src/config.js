// Every tuning number and colour for Dead Man's Chart, in one place.
// The view is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 4000, height: 3000 };
export const STEP = 1 / 60;
export const WIN_GOLD = 500;
export const START_GOLD = 40;
export const START_HULL = 100;
export const START_CREW = 12;
export const START_MORALE = 80;
export const CARGO_CAP = 20;
export const CANNON_COUNT = 4;
export const CANNON_RANGE = 380;
export const CANNON_COOLDOWN = 1.2;
export const CANNON_DAMAGE = 14;
export const BALL_SPEED = 460;
export const ENEMY_HULL = 42;
export const REPAIR_COST = 15;
export const REPAIR_AMOUNT = 40;
export const DIG_SECONDS = 2.0;
export const RUM_EVERY_SECONDS = 30;

// Goods traded between ports. `base` is the mid price in gold; each port
// multiplies it by its own factor, so the same good is cheap in one port
// and dear in another, which is the whole trading game.
export const GOODS = [
  { key: 'rum', name: 'Rum', base: 6 },
  { key: 'sugar', name: 'Sugar', base: 9 },
  { key: 'timber', name: 'Timber', base: 5 },
  { key: 'spice', name: 'Spice', base: 19 },
  { key: 'silk', name: 'Silk', base: 26 },
];

export const PORT_NAMES = ['Port Gull', 'Rum Cay', 'Silk Haven', 'Spice Bay'];

export const PALETTE = {
  seaDeep: '#0a3d4f',
  sea: '#0e5568',
  seaLight: '#17708a',
  wave: '#2a93ad',
  foam: '#cfeef2',
  sand: '#d9c08a',
  sandDark: '#b89a5e',
  palm: '#2e7d4f',
  parchment: '#e6d3a3',
  parchmentDark: '#c9ad72',
  ink: '#2b2118',
  inkSoft: '#5a4630',
  gold: '#f2c94c',
  red: '#c0392b',
  enemySail: '#8e3b2f',
  playerSail: '#f4ead2',
  hullWood: '#6b4423',
  hullDark: '#4a2c14',
  panel: '#1c2f38',
  panelEdge: '#d9c08a',
  text: '#f2ead8',
  muted: '#9db8bd',
  danger: '#ff6b5e',
  ok: '#7fd08a',
};

export const FONT = 'Georgia, "Times New Roman", serif';
export const FONT_UI = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'dead-mans-chart.best-gold';
