// Tinkerfall Yard — staged scenes for screenshots and quick starts.
// Each scene assembles a world from the same part factories the player
// uses, then the game simulates a fixed number of steps so the shot
// catches parts mid-motion. Seeded, so every render matches the last.

import { CFG, makeRng } from './config.js';
import { makeLink } from './physics.js';
import { buildBeam, buildBlock, buildCart, buildCrate, buildRope, pinParticle } from './parts.js';

function giveVelocity(p, vx, vy) {
  p.ox = p.x - vx * CFG.DT;
  p.oy = p.y - vy * CFG.DT;
}

function giveAllVelocity(ps, vx, vy) {
  for (const p of ps) giveVelocity(p, vx, vy);
}

// A truss bridge across the chasm: deck beams + diagonal bracing,
// ends pinned to wooden posts on both cliffs.
export function buildBridge(world, y = CFG.GROUND_Y - 96, sag = 0) {
  const { x0, x1 } = CFG.CHASM;
  const postL = buildBlock(world, x0 - 26, CFG.GROUND_Y - 60, 52, 120, 0, 'stone');
  const postR = buildBlock(world, x1 + 26, CFG.GROUND_Y - 60, 52, 120, 0, 'stone');
  for (const p of [...postL, ...postR]) pinParticle(p);
  const deck = buildBeam(world, x0 - 20, y, x1 + 20, y + sag, 'wood');
  // Truss: alternating diagonals from deck down to a lower chord.
  const lower = buildBeam(world, x0 - 20, y + 58, x1 + 20, y + 58 + sag, 'wood');
  const n = Math.min(deck.length, lower.length);
  for (let i = 0; i < n - 1; i++) {
    world.addLink(makeLink(deck[i], lower[i + 1], 'beam', { stiff: 0.9, breakAt: 0.16, mat: 'wood' }));
    world.addLink(makeLink(lower[i], deck[i + 1], 'beam', { stiff: 0.9, breakAt: 0.16, mat: 'wood' }));
  }
  return { deck, lower, postL, postR };
}

export function buildScene(world, goals, name) {
  const rng = makeRng(name === 'start' ? 11 : name === 'play' ? 22 : name === 'end' ? 33 : 44);
  world.clearPlayerBuilt();
  goals.reset();
  const carts = [];
  const crates = [];
  let steps = 0;

  if (name === 'start') {
    // Cover shot: a big bridge mid-collapse over the chasm.
    const { deck, lower } = buildBridge(world);
    // Tear the middle open BEFORE the sim runs: snap the centremost deck,
    // lower-chord and diagonal links, then let gravity droop the two halves
    // apart while the shot sim runs — a genuine torn bridge, mid-collapse.
    let torn = 0;
    for (const l of world.links) {
      const mx = (l.a.x + l.b.x) / 2;
      if (Math.abs(mx - 1120) < 34 && l.breakAt < Infinity && torn < 5) {
        l.dead = true;
        torn++;
        world.brokenCount++;
        world.spawnDebris(mx, (l.a.y + l.b.y) / 2, 4, CFG.MATERIALS[l.mat]?.color ?? '#b07a3e');
      }
    }
    const mid = Math.floor(deck.length / 2);
    for (let i = mid - 2; i <= mid + 2; i++) {
      if (deck[i]) giveVelocity(deck[i], (rng() - 0.5) * 70, 60 + rng() * 100);
    }
    for (let i = mid - 2; i <= mid + 2; i++) {
      if (lower[i]) giveVelocity(lower[i], (rng() - 0.5) * 60, 50 + rng() * 80);
    }
    const cart = buildCart(world, 700, CFG.GROUND_Y - 60);
    carts.push(cart);
    giveAllVelocity([cart.rear.hub, cart.front.hub], 260, -40);
    // A half-built tower on the left, leaning.
    const t1 = buildBlock(world, 420, CFG.GROUND_Y - 40, 70, 70, 0.06, 'wood');
    const t2 = buildBlock(world, 424, CFG.GROUND_Y - 112, 64, 64, -0.05, 'metal');
    const t3 = buildBlock(world, 416, CFG.GROUND_Y - 178, 56, 56, 0.12, 'wood');
    giveAllVelocity([...t1, ...t2, ...t3], 30, 0);
    // Loose balls and a crate stack on the right bank.
    world.addBall(1420, 300, 18, 'rubber');
    world.addBall(1560, 220, 14, 'stone');
    crates.push(buildCrate(world, 1500, CFG.GROUND_Y - 30, 56));
    crates.push(buildCrate(world, 1500, CFG.GROUND_Y - 92, 52));
    world.addBomb(880, CFG.GROUND_Y - 30);
    steps = 44;
  } else if (name === 'play') {
    // A cart mid-flight over the chasm, rope bridge swaying below.
    const rope = buildRope(world, CFG.CHASM.x0 - 10, CFG.GROUND_Y - 130, CFG.CHASM.x1 + 10, CFG.GROUND_Y - 130);
    pinParticle(rope[0]);
    pinParticle(rope[rope.length - 1]);
    const cart = buildCart(world, 1120, CFG.GROUND_Y - 260);
    carts.push(cart);
    giveAllVelocity([cart.rear.hub, cart.front.hub, cart.deckA, cart.deckB], 420, -260);
    for (const p of cart.rear.rim) giveVelocity(p, 420, -260);
    for (const p of cart.front.rim) giveVelocity(p, 420, -260);
    world.addBall(1000, 380, 16, 'rubber');
    giveVelocity(world.balls[0].p, 200, -300);
    world.addBall(700, 500, 20, 'stone');
    // A wooden tower mid-build on the left bank.
    buildBlock(world, 520, CFG.GROUND_Y - 36, 72, 72, 0.04, 'wood');
    buildBlock(world, 524, CFG.GROUND_Y - 108, 64, 64, -0.03, 'wood');
    buildBlock(world, 518, CFG.GROUND_Y - 176, 56, 56, 0.08, 'metal');
    crates.push(buildCrate(world, 1700, CFG.GROUND_Y - 28, 54));
    crates.push(buildCrate(world, 1760, CFG.GROUND_Y - 28, 54));
    crates.push(buildCrate(world, 1730, CFG.GROUND_Y - 84, 50));
    steps = 30;
  } else if (name === 'end') {
    // The finished bridge, cart arrived, tower standing tall, stars earned.
    buildBridge(world);
    const cart = buildCart(world, 1420, CFG.GROUND_Y - 60);
    carts.push(cart);
    // Tall tower, neatly stacked.
    let y = CFG.GROUND_Y - 36;
    for (let i = 0; i < 7; i++) {
      const s = 74 - i * 5;
      buildBlock(world, 480 + (i % 2 === 0 ? 2 : -2), y - s / 2 + 36 - 36, s, s, (rng() - 0.5) * 0.03, i % 2 ? 'metal' : 'wood');
      y -= s + 2;
    }
    crates.push(buildCrate(world, 1980, CFG.GROUND_Y - 28, 54));
    world.addBall(1620, CFG.GROUND_Y - 20, 18, 'rubber');
    // Mark all three goals complete so the score panel shows 3 stars.
    for (const g of CFG.GOALS) {
      goals.state[g.id].done = true;
      goals.state[g.id].stars = 3;
      goals.state[g.id].progress = 1;
    }
    goals.totalStars = 9;
    goals.score = 900;
    steps = 24;
  } else {
    // Chaos: a bomb goes off in the middle of a busy yard.
    buildBridge(world);
    const cart = buildCart(world, 800, CFG.GROUND_Y - 60);
    carts.push(cart);
    buildBlock(world, 500, CFG.GROUND_Y - 36, 72, 72, 0.05, 'wood');
    buildBlock(world, 504, CFG.GROUND_Y - 108, 64, 64, -0.04, 'wood');
    crates.push(buildCrate(world, 1350, CFG.GROUND_Y - 28, 54));
    crates.push(buildCrate(world, 1410, CFG.GROUND_Y - 28, 54));
    world.addBall(620, 300, 18, 'rubber');
    world.addBall(1500, 260, 16, 'stone');
    const bomb = world.addBomb(1120, CFG.GROUND_Y - 190);
    bomb.fuse = 0.25;
    steps = 30;
  }

  return { carts, crates, steps };
}
