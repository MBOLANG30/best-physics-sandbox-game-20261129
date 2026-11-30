// Tinkerfall Yard — part factories.
// Every buildable thing is assembled from verlet particles + links:
// beams and blocks are rigid lattices, ropes are one-way links,
// wheels are a hub + rim ring with a motor.

import { CFG } from './config.js';
import { makeParticle, makeLink } from './physics.js';

function chain(world, pts, mat, kind, breakAt, stiff = 1) {
  const m = CFG.MATERIALS[mat];
  const ps = pts.map(([x, y], i) => {
    const mass = mat === 'metal' ? 1.6 : 1.0;
    const p = makeParticle(x, y, mass);
    p.r = kind === 'rope' ? 3 : 5;
    p.group = world.particles.length + i;
    p.buoy = 1 / (m?.density ?? 1);
    world.addParticle(p);
    return p;
  });
  for (let i = 0; i < ps.length - 1; i++) {
    world.addLink(makeLink(ps[i], ps[i + 1], kind, {
      stiff, breakAt, mat,
    }));
  }
  return ps;
}

// A beam from (x1,y1) to (x2,y2): a row of particles with neighbour links
// plus skip-one bracing links so it holds its shape until it snaps.
export function buildBeam(world, x1, y1, x2, y2, mat = 'wood') {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(2, Math.round(len / CFG.BEAM_SPACING) + 1);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
  }
  const ps = chain(world, pts, mat, 'beam', CFG.MATERIALS[mat].breakAt);
  for (let i = 0; i < ps.length - 2; i++) {
    world.addLink(makeLink(ps[i], ps[i + 2], 'beam', {
      stiff: 0.85, breakAt: CFG.MATERIALS[mat].breakAt * 1.15, mat,
    }));
  }
  return ps;
}

// A rigid rectangular block: 4 corner particles, edges + both diagonals.
export function buildBlock(world, cx, cy, w = 64, h = 64, angle = 0, mat = 'wood') {
  const c = Math.cos(angle), s = Math.sin(angle);
  const corners = [
    [-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2],
  ].map(([dx, dy]) => [cx + dx * c - dy * s, cy + dx * s + dy * c]);
  const ps = corners.map(([x, y]) => {
    const p = makeParticle(x, y, 2.2 * CFG.MATERIALS[mat].density);
    p.r = 6;
    p.buoy = 1 / CFG.MATERIALS[mat].density;
    world.addParticle(p);
    return p;
  });
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  for (const [i, j] of edges) {
    world.addLink(makeLink(ps[i], ps[j], 'beam', {
      stiff: 1, breakAt: CFG.MATERIALS[mat].breakAt * 1.6, mat,
    }));
  }
  return ps;
}

// A spring: like a beam but soft (stiff 0.3), so it stretches, bounces
// and stores energy — suspension cables, trampolines, slingshots.
export function buildSpring(world, x1, y1, x2, y2, mat = 'rubber') {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(2, Math.round(len / 34) + 1);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
  }
  return chain(world, pts, mat, 'spring', CFG.MATERIALS[mat].breakAt * 1.4, 0.3);
}

// A rope: particles joined by links that only resist stretching,
// so it drapes, swings and goes slack naturally.
export function buildRope(world, x1, y1, x2, y2, mat = 'rubber') {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(2, Math.round(len / CFG.ROPE_SPACING) + 1);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    // Slight sag so a fresh rope never starts perfectly taut.
    const sag = Math.sin(t * Math.PI) * 14;
    pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + sag]);
  }
  return chain(world, pts, mat, 'rope', Infinity);
}

// A cart: two motor wheels + a wooden deck beam between their hubs.
// The player drives it with the wheels' motors.
export function buildCart(world, x, y) {
  const rear = world.addWheel(x - 46, y, 30, true);
  const front = world.addWheel(x + 46, y, 30, true);
  const deckA = makeParticle(x - 46, y - 8, 1.4);
  const deckB = makeParticle(x + 46, y - 8, 1.4);
  deckA.part = 'cart';
  deckB.part = 'cart';
  world.addParticle(deckA);
  world.addParticle(deckB);
  world.addLink(makeLink(rear.hub, deckA, 'beam', { stiff: 1, breakAt: Infinity, mat: 'wood' }));
  world.addLink(makeLink(front.hub, deckB, 'beam', { stiff: 1, breakAt: Infinity, mat: 'wood' }));
  world.addLink(makeLink(deckA, deckB, 'beam', { stiff: 1, breakAt: Infinity, mat: 'wood' }));
  world.addLink(makeLink(rear.hub, front.hub, 'beam', { stiff: 1, breakAt: Infinity, mat: 'metal' }));
  return { rear, front, deckA, deckB };
}

// A breakable target crate: a small rigid box that shatters into debris
// when its links snap.
export function buildCrate(world, cx, cy, size = 52) {
  const ps = buildBlock(world, cx, cy, size, size, 0, 'wood');
  for (const p of ps) p.r = 5;
  return ps;
}

// Anchor a particle to the world (used for rope ends and bridge posts).
export function pinParticle(p) {
  if (p.pinned) return;
  p.savedInv = p.invMass;
  p.pinned = true;
  p.invMass = 0;
  p.ox = p.x; p.oy = p.y;
}

// Free a pinned particle, restoring the mass it had before anchoring.
export function unpinParticle(p) {
  if (!p.pinned) return;
  p.pinned = false;
  p.invMass = p.savedInv ?? 1;
  p.ox = p.x; p.oy = p.y;
}
