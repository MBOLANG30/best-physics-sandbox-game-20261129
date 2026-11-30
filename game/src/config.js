// Tinkerfall Yard — shared tuning and constants.
// One place for every number the physics, parts and renderer agree on,
// so a tweak here retunes the whole yard at once.

export const CFG = {
  // World space is pixels at zoom 1. Ground line y = GROUND_Y.
  WORLD_W: 2600,
  GROUND_Y: 640,
  CHASM: { x0: 980, x1: 1260 }, // the gap the bridge goal must span
  WATER: { x0: 980, x1: 1260, y: 700 }, // the pond in the chasm pit
  RIGHT_PLATFORM_X: 1260,
  TARGET_X: 1850, // launch goal landing line

  GRAVITY: 980, // px / s^2
  GRAVITY_LEVELS: [980, 420, 0, -420], // normal, moon, zero-g, upside-down
  WIND_MAX: 260,
  DT: 1 / 60,
  SUBSTEPS: 2,
  CONSTRAINT_ITERS: 4,
  AIR_DRAG: 0.999,
  BOUNCE: 0.35,

  SNAP: 20, // build grid, px
  BEAM_SPACING: 46, // particles along a beam
  ROPE_SPACING: 26,
  MAX_PARTS: 900,

  // Material table: density scales mass, breakAt is the strain that snaps a link.
  MATERIALS: {
    wood:   { density: 1.0, breakAt: 0.16, color: '#b07a3e', dark: '#8a5a28', light: '#d9a55e' },
    metal:  { density: 2.4, breakAt: 0.34, color: '#7d8aa0', dark: '#55627a', light: '#a9b6cc' },
    rubber: { density: 0.7, breakAt: 0.55, color: '#3e3a38', dark: '#262322', light: '#5c564f' },
    stone:  { density: 3.2, breakAt: 0.22, color: '#9a938a', dark: '#6f6960', light: '#c2bbb1' },
  },

  TOOLS: [
    { id: 'beam',  label: 'Beam',  hint: 'Drag to stretch a beam' },
    { id: 'block', label: 'Block', hint: 'Click to drop a block' },
    { id: 'wheel', label: 'Wheel', hint: 'Click to add a motor wheel' },
    { id: 'rope',  label: 'Rope',  hint: 'Drag to hang a rope' },
    { id: 'spring', label: 'Spring', hint: 'Drag to stretch a bouncy spring' },
    { id: 'pin',   label: 'Pin',   hint: 'Click a part to anchor it (click again to free it)' },
    { id: 'ball',  label: 'Ball',  hint: 'Click to drop a ball' },
    { id: 'bomb',  label: 'Bomb',  hint: 'Click to plant a bomb' },
    { id: 'erase', label: 'Eraser', hint: 'Click or drag to delete' },
  ],

  GOALS: [
    { id: 'bridge', name: 'Bridge the Gap', blurb: 'Span the chasm and drive the cart across.', target: 1 },
    { id: 'tower',  name: 'Tower High', blurb: 'Stack a tower 480 px tall or higher.', target: 480 },
    { id: 'launch', name: 'Launch the Cart', blurb: 'Launch the cart past the red flag.', target: 1 },
    { id: 'splash', name: 'Splash Down', blurb: 'Float two balls on the pond in the chasm.', target: 2 },
  ],

  KEYS: {
    pause: 'Space',
    gravity: 'KeyG',
    reset: 'KeyR',
    delete: 'Delete',
    undo: 'KeyZ',
    rotateL: 'KeyQ',
    rotateR: 'KeyE',
    wind: 'KeyW',
  },

  COLORS: {
    skyTop: '#7ec3ee',
    skyMid: '#bfe3f7',
    skyBot: '#f6e3b4',
    hillFar: '#8fb98a',
    hillNear: '#6da368',
    dirt: '#7a5230',
    dirtDark: '#5d3c22',
    grass: '#58a34a',
    flag: '#e5484d',
    gold: '#f5b301',
    waterTop: '#4f9fd8',
    waterDeep: '#1d5f8a',
  },
};

// Deterministic RNG (mulberry32) so staged scenes render the same every run.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
