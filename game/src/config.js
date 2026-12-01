// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// Emberfall Isle: a survivor on an ember-lit island. One full day is 150 seconds: 90 s of
// daylight, a short dusk, then a night when ember wolves hunt.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Seconds in one full day/night cycle. Day is the first 60% of it. */
export const DAY_LENGTH = 150;
export const DAY_FRACTION = 0.6;

export const PLAYER = {
  radius: 15,
  speed: 235,
  maxHp: 100,
  maxHunger: 100,
  /** Hunger drains from full to empty in this many seconds. */
  hungerSeconds: 260,
  /** Health regained per second while hunger is above half. */
  hpRegen: 2.5,
  /** Health regained per second while standing in campfire light. */
  fireRegen: 4,
  /** Health regained per second while standing by a shelter. */
  shelterRegen: 6,
  attackRange: 66,
  attackCooldown: 0.38,
  invulnerable: 0.9,
};

export const WEAPON = {
  hands: { damage: 1, label: 'Hands' },
  axe: { damage: 2, label: 'Axe' },
};

/** What each node takes to break, and what it drops. */
export const NODE = {
  tree: { hp: 3, handsHp: 6, wood: 5, fiber: 1, label: 'Pine' },
  rock: { hp: 3, handsHp: 0, stone: 4, label: 'Rock' },
  bush: { hp: 1, handsHp: 1, berry: 3, label: 'Berry bush' },
  tuft: { hp: 1, handsHp: 1, fiber: 2, label: 'Dry grass' },
};

export const WOLF = {
  radius: 14,
  speed: 205,
  hp: 6,
  damage: 10,
  attackCooldown: 1.1,
  meat: 2,
  fiber: 1,
  /** Wolves pace outside this radius of a lit campfire instead of closing in. */
  fireKeepOut: 165,
  /** How many wolves may hunt at once. */
  maxAlive: 6,
};

/** Crafting recipes, in hotbar order. */
export const RECIPES = [
  { key: '1', id: 'axe', name: 'Axe', cost: { wood: 3, fiber: 2 }, hint: 'Chop + mine 2x faster, fight' },
  { key: '2', id: 'torch', name: 'Torch', cost: { wood: 2, fiber: 1 }, hint: 'Light that follows you' },
  { key: '3', id: 'campfire', name: 'Campfire', cost: { wood: 5, stone: 3 }, hint: 'Light + warmth, wolves keep away' },
  { key: '4', id: 'wall', name: 'Wood wall', cost: { wood: 4 }, hint: 'Blocks the wolves' },
  { key: '5', id: 'shelter', name: 'Shelter', cost: { wood: 8, stone: 2 }, hint: 'Rest here: heal, hunger drains slower' },
];

export const FOOD = {
  berry: { hunger: 25, label: 'Berry' },
  meat: { hunger: 40, label: 'Roast meat' },
};

export const WALL = { width: 46, height: 18, hp: 30 };
export const FIRE = { lightRadius: 175, keepOut: 165 };
export const TORCH = { lightRadius: 115 };
export const SHELTER = { radius: 64 };

/** How many of each node the island starts with. */
export const SPAWN = { trees: 14, rocks: 8, bushes: 8, tufts: 10 };

/** Score: one point per day survived, plus kills and gathers. */
export const SCORE = { perDay: 100, perWolf: 25, perGather: 1 };

export const PALETTE = {
  backdrop: '#0d0f16',
  grass: '#4a7a3d',
  grassDark: '#3e6834',
  grassLight: '#578a46',
  dirt: '#7a5c38',
  water: '#2b4d6b',
  treeTrunk: '#6b4a2b',
  treeTop: '#2e6b2f',
  treeTopLight: '#3f8a3c',
  rock: '#8d8d94',
  rockDark: '#6e6e75',
  berry: '#c73e4e',
  fiber: '#d8c25a',
  player: '#e8b34b',
  playerDark: '#8a5a2b',
  wolf: '#3a3230',
  wolfEye: '#ff7a2f',
  fire: '#ff9a2f',
  fireCore: '#ffd23e',
  wall: '#8a6a42',
  shelter: '#a9805a',
  hudPanel: 'rgba(12, 14, 20, 0.72)',
  hudBorder: 'rgba(255, 255, 255, 0.16)',
  text: '#f2ede2',
  muted: '#b9b2a0',
  hp: '#e5484d',
  hunger: '#f2a33c',
  day: '#ffd23e',
  night: '#7fa8e8',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'emberfall-isle.best';
