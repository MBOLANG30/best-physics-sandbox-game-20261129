// Tinkerfall Yard — verlet physics world.
// Particles + distance links, written from scratch for this game.
// No libraries, no network: gravity, wind, constraints, breaking, wheels.

import { CFG } from './config.js';
import { applyWater } from './water.js';
import { burstFlash, stepFx } from './fx.js';

let nextId = 1;

export function makeParticle(x, y, mass = 1, pinned = false) {
  return {
    id: nextId++, x, y, ox: x, oy: y,
    invMass: pinned ? 0 : 1 / Math.max(0.05, mass),
    pinned, r: 5, dead: false, group: 0,
    buoy: 1, // 1 / material density: >1 floats, <1 sinks
    inWater: false,
  };
}

export function makeLink(a, b, kind = 'beam', opts = {}) {
  const rest = opts.rest ?? Math.hypot(a.x - b.x, a.y - b.y);
  return {
    id: nextId++, a, b, rest, kind,
    stiff: opts.stiff ?? 1,
    breakAt: opts.breakAt ?? Infinity, // strain that snaps the link
    stress: 0, dead: false,
    mat: opts.mat ?? 'wood',
  };
}

export class World {
  constructor() {
    this.particles = [];
    this.links = [];
    this.wheels = []; // { hub, rim[], spokes[], motor, dir, speed, r }
    this.balls = []; // { p, r, mat } — round bodies that roll and bounce
    this.bombs = []; // { p, fuse, r }
    this.debris = []; // { x, y, vx, vy, life, color, size }
    this.gravity = CFG.GRAVITY;
    this.wind = 0;
    this.time = 0;
    this.events = []; // { type: 'break'|'boom'|'thud'|'land'|'splash', x, y, mag }
    this.shake = 0;
    this.brokenCount = 0;
    this.confetti = []; // celebration particles (fx.js)
    this.flash = null; // explosion flash ring (fx.js)
  }

  addParticle(p) { this.particles.push(p); return p; }
  addLink(l) { this.links.push(l); return l; }

  // --- bodies ------------------------------------------------------------
  addBall(x, y, r = 16, mat = 'rubber') {
    const p = makeParticle(x, y, r * r * 0.004 * (CFG.MATERIALS[mat]?.density ?? 1));
    p.r = r;
    p.buoy = 1 / (CFG.MATERIALS[mat]?.density ?? 1);
    p.part = 'ball';
    this.particles.push(p);
    this.balls.push({ p, r, mat });
    return p;
  }

  addBomb(x, y) {
    const p = makeParticle(x, y, 0.6);
    p.r = 13;
    p.buoy = 0.8; // bombs sink
    p.part = 'bomb';
    this.particles.push(p);
    const bomb = { p, fuse: 2.2, r: 13 };
    this.bombs.push(bomb);
    return bomb;
  }

  // A motor wheel: hub particle + rim ring, spokes keep it round,
  // motor spins the rim around the hub when running.
  addWheel(cx, cy, r = 34, motor = true) {
    const hub = makeParticle(cx, cy, 2.2);
    hub.r = 9;
    // Neutrally buoyant as a unit: hub and rim share buoy 1.0, so a cart
    // that drives into the pond floats instead of tearing its own
    // spokes apart (a rim that floats while its hub sinks snaps the
    // wheel and catapults the cart — seen in live play, fixed here).
    hub.buoy = 1.0;
    hub.part = 'wheel';
    this.particles.push(hub);
    const rim = [];
    const N = 10;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const p = makeParticle(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0.9);
      p.r = 7;
      p.buoy = 1.0;
      p.part = 'wheel';
      this.particles.push(p);
      rim.push(p);
    }
    for (let i = 0; i < N; i++) {
      this.links.push(makeLink(rim[i], rim[(i + 1) % N], 'rod', { stiff: 1, breakAt: Infinity, mat: 'rubber' }));
      this.links.push(makeLink(hub, rim[i], 'rod', { stiff: 1, breakAt: Infinity, mat: 'metal' }));
    }
    const wheel = { hub, rim, motor, dir: 1, speed: 7.5, r };
    this.wheels.push(wheel);
    return wheel;
  }

  // --- simulation --------------------------------------------------------
  step(dt) {
    this.time += dt;
    const g = this.gravity;
    const w = this.wind;
    for (const p of this.particles) {
      if (p.dead || p.pinned) continue;
      const vx = (p.x - p.ox) * CFG.AIR_DRAG;
      const vy = (p.y - p.oy) * CFG.AIR_DRAG;
      p.ox = p.x; p.oy = p.y;
      p.x += vx + w * p.invMass * dt * dt * 60;
      p.y += vy + g * dt * dt;
    }
    // Pond water: drag, buoyancy and splashes for anything in the chasm.
    applyWater(this, dt);
    // Motor wheels: spin rim particles around the hub.
    for (const wh of this.wheels) {
      if (!wh.motor) continue;
      // A motor stalls the moment its rim touches the pond: a spinning
      // wheel half-submerged pumps energy into its own spokes until
      // they snap and the cart catapults (seen in live play). Stalled,
      // the cart just bobs in the pond — build a bridge to cross it.
      if (wh.rim.some((p) => p.inWater)) continue;
      const ang = wh.dir * wh.speed * dt;
      const c = Math.cos(ang), s = Math.sin(ang);
      for (const p of wh.rim) {
        if (p.dead) continue;
        const dx = p.x - wh.hub.x, dy = p.y - wh.hub.y;
        p.x = wh.hub.x + dx * c - dy * s;
        p.y = wh.hub.y + dx * s + dy * c;
      }
      // Traction: a motor wheel touching solid ground grips it and drives
      // the hub forward (up to a top speed). Without this the wheel spins
      // in place — the ground has no friction to push against otherwise.
      const { x0, x1 } = CFG.CHASM;
      const grounded = wh.rim.some((p) => !p.dead
        && p.y > CFG.GROUND_Y - wh.r - 8
        && !(p.x > x0 && p.x < x1));
      if (grounded) {
        const hvx = (wh.hub.x - wh.hub.ox) / dt;
        if (hvx * wh.dir < 260) wh.hub.x += wh.dir * 420 * dt * dt;
      }
    }
    // Constraint relaxation.
    for (let it = 0; it < CFG.CONSTRAINT_ITERS; it++) {
      for (const l of this.links) {
        if (l.dead) continue;
        const { a, b } = l;
        if (a.dead || b.dead) continue;
        let dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        if (l.kind === 'rope' && d <= l.rest) continue; // ropes only pull
        const diff = (d - l.rest) / d;
        const wsum = a.invMass + b.invMass;
        if (wsum === 0) continue;
        const k = l.stiff * 0.5;
        const fa = (a.invMass / wsum) * diff * k;
        const fb = (b.invMass / wsum) * diff * k;
        a.x += dx * fa; a.y += dy * fa;
        b.x -= dx * fb; b.y -= dy * fb;
        l.stress = Math.abs(diff);
      }
    }
    // Break over-strained links, with debris + event.
    for (const l of this.links) {
      if (l.dead || l.breakAt === Infinity) continue;
      if (l.stress > l.breakAt) {
        l.dead = true;
        this.brokenCount++;
        const mx = (l.a.x + l.b.x) / 2, my = (l.a.y + l.b.y) / 2;
        this.events.push({ type: 'break', x: mx, y: my, mag: l.stress });
        this.spawnDebris(mx, my, 5, CFG.MATERIALS[l.mat]?.color ?? '#b07a3e');
      }
    }
    this.collide();
    this.updateBombs(dt);
    // Debris drift.
    for (const d of this.debris) {
      d.life -= dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.vy += CFG.GRAVITY * 0.55 * dt;
      if (d.y > CFG.GROUND_Y - 2) { d.y = CFG.GROUND_Y - 2; d.vy *= -0.3; d.vx *= 0.7; }
    }
    this.debris = this.debris.filter((d) => d.life > 0);
    stepFx(this, dt);
    this.shake = Math.max(0, this.shake - dt * 22);
  }

  collide() {
    const gy = CFG.GROUND_Y;
    const { x0, x1 } = CFG.CHASM;
    for (const p of this.particles) {
      if (p.dead || p.pinned) continue;
      // Chasm walls FIRST: below the ground line the cliff faces are
      // solid. A particle that drifts into the dirt is pushed back out
      // of the wall instead of being snapped up onto the far bank by
      // the floor check below — that teleport used to stretch wheels
      // 175 px and catapult the cart out of the pond (seen in live play).
      if (p.y > gy) {
        if (p.x > x1 - p.r && p.x < x1 + 60) { p.x = x1 - p.r; p.ox = p.x; }
        else if (p.x < x0 + p.r && p.x > x0 - 60) { p.x = x0 + p.r; p.ox = p.x; }
      }
      const overChasm = p.x > x0 && p.x < x1;
      // The chasm pit has a floor (the pond bed, 260 below ground), so
      // things that sink come to rest instead of falling forever.
      const floor = overChasm ? gy + 260 - p.r : gy - p.r;
      if (p.y > floor) {
        const impact = p.y - p.oy; // verlet velocity just before the hit
        p.y = floor;
        // Reverse the velocity with damping: oy = y + v * BOUNCE.
        p.oy = p.y + impact * CFG.BOUNCE;
        if (impact > 7) this.events.push({ type: 'thud', x: p.x, y: p.y, mag: impact });
      }
      if (p.x < p.r) { p.x = p.r; }
      if (p.x > CFG.WORLD_W - p.r) { p.x = CFG.WORLD_W - p.r; }
      if (p.y < p.r) { p.y = p.r; }
    }
    // Ball-to-ball soft repulsion so piles settle instead of merging.
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) {
        const A = this.balls[i].p, B = this.balls[j].p;
        if (A.dead || B.dead) continue;
        const dx = B.x - A.x, dy = B.y - A.y;
        const d = Math.hypot(dx, dy);
        const min = this.balls[i].r + this.balls[j].r;
        if (d > 0.01 && d < min) {
          const push = (min - d) / d * 0.4;
          const wa = A.invMass, wb = B.invMass, ws = wa + wb || 1;
          A.x -= dx * push * (wa / ws); A.y -= dy * push * (wa / ws);
          B.x += dx * push * (wb / ws); B.y += dy * push * (wb / ws);
        }
      }
    }
  }

  updateBombs(dt) {
    for (const b of this.bombs) {
      if (b.p.dead) continue;
      b.fuse -= dt;
      if (b.fuse <= 0) this.explode(b);
    }
    this.bombs = this.bombs.filter((b) => !b.p.dead);
  }

  explode(bomb) {
    const { x, y } = bomb.p;
    bomb.p.dead = true;
    this.events.push({ type: 'boom', x, y, mag: 1 });
    this.shake = 14;
    burstFlash(this, x, y);
    this.spawnDebris(x, y, 26, '#ff9d2e');
    this.spawnDebris(x, y, 14, '#5a5348');
    const R = 260;
    for (const p of this.particles) {
      if (p.dead || p.pinned) continue;
      const dx = p.x - x, dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d < R && d > 1) {
        const f = (1 - d / R) * 620 * p.invMass;
        p.x += (dx / d) * f * 0.016;
        p.y += (dy / d) * f * 0.016 - 3;
      }
    }
    for (const l of this.links) {
      if (l.dead) continue;
      const mx = (l.a.x + l.b.x) / 2, my = (l.a.y + l.b.y) / 2;
      if (Math.hypot(mx - x, my - y) < R * 0.8) {
        l.dead = true;
        this.brokenCount++;
        this.spawnDebris(mx, my, 3, CFG.MATERIALS[l.mat]?.color ?? '#b07a3e');
      }
    }
  }

  spawnDebris(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 260;
      this.debris.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
        life: 0.5 + Math.random() * 0.9,
        color, size: 2 + Math.random() * 4,
      });
    }
    if (this.debris.length > 420) this.debris.splice(0, this.debris.length - 420);
  }

  // Remove everything the player built (keeps the ground / goals).
  // Arrays are emptied outright: dead-marking would let them grow
  // without bound across repeated clears and undos.
  clearPlayerBuilt() {
    this.particles.length = 0;
    this.links.length = 0;
    this.wheels.length = 0;
    this.balls.length = 0;
    this.bombs.length = 0;
    this.debris.length = 0;
    this.brokenCount = 0;
  }

  // Serialize the player-built world for undo / snapshots.
  serialize() {
    const idx = new Map(this.particles.map((p, i) => [p, i]));
    return JSON.stringify({
      particles: this.particles.map((p) => [p.x, p.y, p.invMass, p.pinned ? 1 : 0, p.r, p.buoy ?? 1, p.part ?? '']),
      links: this.links.map((l) => [idx.get(l.a), idx.get(l.b), l.kind, l.rest, l.stiff, l.breakAt, l.mat]),
      wheels: this.wheels.map((w) => [idx.get(w.hub), w.rim.map((p) => idx.get(p)), w.motor ? 1 : 0, w.dir, w.r, w.speed]),
      balls: this.balls.map((b) => [idx.get(b.p), b.r, b.mat]),
      bombs: this.bombs.map((b) => [idx.get(b.p), b.fuse]),
    });
  }

  deserialize(json) {
    const data = JSON.parse(json);
    this.clearPlayerBuilt();
    const ps = data.particles.map(([x, y, inv, pinned, r, buoy, part]) => {
      const p = makeParticle(x, y, inv > 0 ? 1 / inv : 1, !!pinned);
      p.r = r;
      p.buoy = buoy ?? 1;
      if (part) p.part = part;
      this.particles.push(p);
      return p;
    });
    for (const [ai, bi, kind, rest, stiff, breakAt, mat] of data.links) {
      this.links.push(makeLink(ps[ai], ps[bi], kind, { rest, stiff, breakAt, mat }));
    }
    for (const [hubI, rimI, motor, dir, r, speed] of data.wheels) {
      this.wheels.push({ hub: ps[hubI], rim: rimI.map((i) => ps[i]), motor: !!motor, dir, speed: speed ?? 7.5, r: r ?? 34 });
    }
    for (const [pi, r, mat] of data.balls) this.balls.push({ p: ps[pi], r, mat });
    for (const [pi, fuse] of data.bombs) this.bombs.push({ p: ps[pi], fuse, r: 13 });
  }

  get liveParticles() { return this.particles.filter((p) => !p.dead); }
  get liveLinks() { return this.links.filter((l) => !l.dead); }
}
