// Tinkerfall Yard — game entrypoint.
// Wires world + input + renderer + goals + sound into one loop, owns the
// toolbar/HUD, and stages the deterministic ?shot= scenes for screenshots.

import { CFG } from './config.js';
import { World } from './physics.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';
import { Goals } from './goals.js';
import { buildScene } from './scenes.js';
import { buildCart, buildBlock, buildCrate } from './parts.js';
import { burstConfetti } from './fx.js';

const canvas = document.getElementById('game');
const $ = (id) => document.getElementById(id);

export const game = {
  canvas,
  world: new World(),
  goals: new Goals(),
  sound: new SoundBank(),
  renderer: null,
  input: null,
  camera: { x: 650, y: 350, zoom: 0.78, ox: 0, oy: 0 },
  tool: 'beam',
  material: 'wood',
  paused: false,
  running: true,
  gravityIdx: 0,
  windLevel: 0,
  carts: [],
  crates: [],
  undoStack: [],
  shotMode: null,
  shotSteps: 0,
  shotDone: false,
};

function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 1280;
  const h = canvas.clientHeight || 720;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  game.camera.ox = canvas.width / 2;
  game.camera.oy = canvas.height / 2;
}

function pushUndo() {
  game.undoStack.push(game.world.serialize());
  if (game.undoStack.length > 25) game.undoStack.shift();
}

function undo() {
  const snap = game.undoStack.pop();
  if (!snap) return;
  game.world.deserialize(snap);
  game.carts = game.carts.filter((c) => !c.rear.hub.dead);
  refreshHUD();
}

function setTool(id) {
  game.tool = id;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === id));
  $('hint').textContent = CFG.TOOLS.find((t) => t.id === id)?.hint ?? '';
  game.sound.click();
}

function setMaterial(mat) {
  game.material = mat;
  document.querySelectorAll('.mat').forEach((b) => b.classList.toggle('active', b.dataset.mat === mat));
}

function togglePause() {
  game.paused = !game.paused;
  $('pauseBtn').textContent = game.paused ? '▶ Play' : '⏸ Pause';
  $('pauseBtn').classList.toggle('active', game.paused);
}

function cycleGravity() {
  game.gravityIdx = (game.gravityIdx + 1) % CFG.GRAVITY_LEVELS.length;
  game.world.gravity = CFG.GRAVITY_LEVELS[game.gravityIdx];
  const names = ['Normal', 'Moon', 'Zero-G', 'Upside-down'];
  $('gravBtn').textContent = `Gravity: ${names[game.gravityIdx]}`;
  game.sound.click();
}

function cycleWind() {
  game.windLevel = (game.windLevel + 1) % 3;
  game.world.wind = [0, 160, -160][game.windLevel];
  $('windBtn').textContent = ['Wind: Off', 'Wind: →', 'Wind: ←'][game.windLevel];
  game.sound.click();
}

function spawnCart() {
  pushUndo();
  const c = buildCart(game.world, game.camera.x + 500, CFG.GROUND_Y - 120);
  game.carts.push(c);
  game.sound.place();
}

function clearWorld() {
  pushUndo();
  game.world.clearPlayerBuilt();
  game.carts = [];
  game.crates = [];
  game.goals.reset();
  refreshHUD();
}

function resetWorld() {
  clearWorld();
  startYard();
}

// The default free-play yard: a starter bridge frame, a cart, crates,
// and a tower base — something to play with the moment the game opens.
function startYard() {
  const w = game.world;
  buildBlock(w, 420, CFG.GROUND_Y - 36, 72, 72, 0, 'wood');
  buildBlock(w, 424, CFG.GROUND_Y - 108, 64, 64, 0, 'wood');
  game.crates.push(buildCrate(w, 1560, CFG.GROUND_Y - 28, 56));
  game.crates.push(buildCrate(w, 1620, CFG.GROUND_Y - 28, 56));
  game.crates.push(buildCrate(w, 1590, CFG.GROUND_Y - 84, 50));
  const cart = buildCart(w, 620, CFG.GROUND_Y - 60);
  game.carts.push(cart);
  w.addBall(300, 300, 18, 'rubber');
}

function refreshHUD() {
  const g = game.goals;
  $('score').textContent = `Score ${g.score}`;
  $('stars').textContent = '★'.repeat(g.totalStars) + '☆'.repeat(Math.max(0, 12 - g.totalStars));
  for (const goal of CFG.GOALS) {
    const st = g.state[goal.id];
    const el = $(`goal-${goal.id}`);
    if (!el) continue;
    el.querySelector('.g-stars').textContent = '★'.repeat(st.stars) + '☆'.repeat(3 - st.stars);
    el.querySelector('.g-bar').style.width = `${Math.round(st.progress * 100)}%`;
    el.classList.toggle('done', st.done);
  }
  $('parts').textContent = `${game.world.liveParticles.length} parts · ${game.world.liveLinks.length} links · ${game.world.brokenCount} broken`;
}

function handleEvents() {
  for (const ev of game.world.events) {
    if (ev.type === 'break') game.sound.snap();
    else if (ev.type === 'boom') game.sound.boom();
    else if (ev.type === 'splash') game.sound.splash(ev.mag);
    else if (ev.type === 'thud') game.sound.thud(ev.mag);
  }
  game.world.events.length = 0;
  if (game.goals.justWon) {
    game.sound.win();
    // Confetti rains over the yard when a goal is won.
    burstConfetti(game.world, game.camera.x, game.camera.y - 120, 70);
    const el = $(`goal-${game.goals.justWon}`);
    if (el) el.classList.add('flash');
    setTimeout(() => el && el.classList.remove('flash'), 1200);
  }
  // Creak when any live link is close to snapping.
  for (const l of game.world.liveLinks) {
    if (l.breakAt !== Infinity && l.stress > l.breakAt * 0.8) {
      game.sound.creak();
      break;
    }
  }
}

let last = performance.now();
let acc = 0;
let hudAcc = 1;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  game.input.update(dt);
  if (game.running && !game.paused) {
    acc += dt;
    const step = CFG.DT;
    let n = 0;
    while (acc >= step && n < 5) {
      for (let s = 0; s < CFG.SUBSTEPS; s++) game.world.step(step / CFG.SUBSTEPS);
      if (!game.shotMode) game.goals.update(game.world, game.carts, game.crates);
      acc -= step;
      n++;
    }
    handleEvents();
    // Shot staging counts PHYSICS steps, not frames: headless frames run
    // slower than real time, so frame counting would over-simulate.
    if (game.shotMode && !game.shotDone) {
      game.shotSteps -= n;
      if (game.shotSteps <= 0) {
        game.shotDone = true;
        game.paused = true; // freeze the staged frame exactly as built
        window.__shotReady = true;
      }
    }
  }
  game.renderer.draw(game, dt);
  // HUD text is cheap but DOM writes every frame are not free — 10 Hz is plenty.
  hudAcc += dt;
  if (hudAcc > 0.1) {
    hudAcc = 0;
    refreshHUD();
  }
}

function buildToolbar() {
  const bar = $('toolbar');
  for (const t of CFG.TOOLS) {
    const b = document.createElement('button');
    b.className = 'tool';
    b.dataset.tool = t.id;
    b.textContent = t.label;
    b.title = `${t.hint} (key ${CFG.TOOLS.indexOf(t) + 1})`;
    b.addEventListener('click', () => setTool(t.id));
    bar.appendChild(b);
  }
  const mats = $('materials');
  for (const m of ['wood', 'metal', 'rubber', 'stone']) {
    const b = document.createElement('button');
    b.className = 'mat';
    b.dataset.mat = m;
    b.textContent = m[0].toUpperCase() + m.slice(1);
    b.addEventListener('click', () => setMaterial(m));
    mats.appendChild(b);
  }
  $('pauseBtn').addEventListener('click', togglePause);
  $('gravBtn').addEventListener('click', cycleGravity);
  $('windBtn').addEventListener('click', cycleWind);
  $('cartBtn').addEventListener('click', spawnCart);
  $('clearBtn').addEventListener('click', clearWorld);
  $('resetBtn').addEventListener('click', resetWorld);
  $('undoBtn').addEventListener('click', undo);
  $('soundBtn').addEventListener('click', () => {
    game.sound.muted = !game.sound.muted;
    $('soundBtn').textContent = game.sound.muted ? '🔇 Sound' : '🔊 Sound';
  });
  for (const goal of CFG.GOALS) {
    const row = document.createElement('div');
    row.className = 'goal';
    row.id = `goal-${goal.id}`;
    row.innerHTML = `<div class="g-name">${goal.name}</div>
      <div class="g-blurb">${goal.blurb}</div>
      <div class="g-track"><div class="g-bar"></div></div>
      <div class="g-stars">☆☆☆</div>`;
    $('goals').appendChild(row);
  }
  setTool('beam');
  setMaterial('wood');
}

function boot() {
  fitCanvas();
  window.addEventListener('resize', fitCanvas);
  game.renderer = new Renderer(canvas);
  game.input = new Input(game);
  game.input.attach(canvas);
  // Expose the actions the input layer calls back into.
  game.pushUndo = pushUndo;
  game.undo = undo;
  game.setTool = setTool;
  game.togglePause = togglePause;
  game.cycleGravity = cycleGravity;
  game.cycleWind = cycleWind;
  game.resetWorld = resetWorld;
  game.clearWorld = clearWorld;
  game.spawnCart = spawnCart;
  buildToolbar();

  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (shot && ['start', 'play', 'end', 'chaos'].includes(shot)) {
    game.shotMode = shot;
    const scene = buildScene(game.world, game.goals, shot);
    game.carts = scene.carts;
    game.crates = scene.crates;
    game.shotSteps = scene.steps;
    // Frame the action on the chasm: camera holds the world point at
    // screen centre, so cam.y ~420 puts the ground in the lower third
    // and the pond in view.
    game.camera.x = shot === 'end' ? 1080 : shot === 'start' ? 1050 : 1120;
    game.camera.y = shot === 'end' ? 400 : 420;
    game.camera.zoom = shot === 'end' ? 0.62 : 0.72;
    game.paused = false;
    // Staged progress bars (no stars — goals are not evaluated in shot mode).
    const prog = {
      start: { bridge: 0.55, tower: 0.4, launch: 0.3, splash: 0.5 },
      play: { bridge: 0.8, tower: 0.5, launch: 0.75, splash: 0.5 },
      chaos: { bridge: 0.3, tower: 0.2, launch: 0.15, splash: 0.2 },
    }[shot];
    if (prog) {
      for (const id of Object.keys(prog)) game.goals.state[id].progress = prog[id];
    }
  } else {
    startYard();
    game.camera.x = 650;
    game.camera.y = 350;
  }
  refreshHUD();
  window.__game = game; // debug handle: lets a play-test read live world state
  requestAnimationFrame(loop);
}

boot();
