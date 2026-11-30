// Tinkerfall Yard — water in the chasm.
// The pit below the bridge holds a pond: anything that falls in gets wet.
// Buoyancy is per-particle (buoy = 1 / material density): rubber balls
// bob at the surface, wood hovers, metal and stone sink. A fast entry
// throws a splash of droplets and a sound.

import { CFG } from './config.js';

export const WATER = CFG.WATER; // { x0, x1, y } — the pond's surface line

export function inWaterX(x) {
  return x > WATER.x0 && x < WATER.x1;
}

// One substep of water physics for every live particle. Called from
// World.step right after gravity integration, while the verlet velocity
// is still (p - pPrev). Drag bleeds velocity, buoyancy pushes up in
// proportion to the particle's buoy factor, and a fast surface crossing
// throws a splash.
export function applyWater(world, dt) {
  const wy = WATER.y;
  for (const p of world.particles) {
    if (p.dead || p.pinned) continue;
    if (!inWaterX(p.x)) {
      p.inWater = false;
      continue;
    }
    const vy = (p.y - p.oy) / dt; // px / s, this substep's velocity
    const wasIn = !!p.inWater;
    if (p.y > wy) {
      // Drag: water is thick — bleed velocity, frame-rate independent
      // (factor 0.35 per second, applied per substep).
      const drag = Math.pow(0.35, dt);
      const vx = (p.x - p.ox) * drag;
      const vyy = (p.y - p.oy) * drag;
      p.ox = p.x - vx;
      p.oy = p.y - vyy;
      // Buoyancy: upward accel scaled by the particle's buoy factor.
      // Rubber (1.43) nets upward and floats; wood (1.0) hovers;
      // metal (0.42) and stone (0.31) sink.
      p.y -= CFG.GRAVITY * p.buoy * 1.05 * dt * dt;
      if (!wasIn && vy > 160) {
        world.events.push({ type: 'splash', x: p.x, y: wy, mag: vy });
        world.spawnDebris(p.x, wy - 4, 12, '#cfeaff');
        world.spawnDebris(p.x, wy - 4, 6, '#4f9fd8');
      }
      p.inWater = true;
    } else {
      p.inWater = false;
    }
  }
}

// Deterministic bubble layout: bubbles rise from the pond floor and loop,
// their height driven by the world clock so staged shots render the same.
export function bubbleLayout(time) {
  const out = [];
  const floor = CFG.GROUND_Y + 240;
  const depth = floor - WATER.y;
  for (let i = 0; i < 10; i++) {
    const rise = (i * 137 + time * 26) % depth;
    out.push({
      x: WATER.x0 + 14 + ((i * 53) % (WATER.x1 - WATER.x0 - 28)),
      y: floor - rise,
      r: 2 + (i % 3),
    });
  }
  return out;
}

// Points along the pond's surface, rippling with the world clock.
export function surfacePoints(time, step = 20) {
  const pts = [];
  for (let x = WATER.x0; x <= WATER.x1; x += step) {
    pts.push([x, WATER.y + Math.sin(x * 0.05 + time * 2.2) * 3]);
  }
  return pts;
}
