// Tinkerfall Yard — celebration effects.
// A confetti burst when a goal is won, and a flash ring when a bomb goes
// off. State lives on the world, the world steps it, the renderer draws it.

import { CFG } from './config.js';

const CONFETTI_COLORS = ['#f5b301', '#e5484d', '#58a34a', '#4f9fd8', '#ff8fd1', '#fff3c4'];

export function burstConfetti(world, x, y, n = 60) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 120 + Math.random() * 320;
    world.confetti.push({
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 260,
      life: 1.2 + Math.random() * 0.8,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      size: 3 + Math.random() * 4,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 9,
    });
  }
}

export function burstFlash(world, x, y) {
  world.flash = { x, y, t: 0.4, max: 0.4 };
}

export function stepFx(world, dt) {
  for (const c of world.confetti) {
    c.life -= dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += CFG.GRAVITY * 0.55 * dt;
    c.vx *= 0.995;
    c.rot += c.vr * dt;
    if (c.y > CFG.GROUND_Y - 2) {
      c.y = CFG.GROUND_Y - 2;
      c.vy *= -0.35;
      c.vx *= 0.7;
    }
  }
  world.confetti = world.confetti.filter((c) => c.life > 0);
  if (world.flash) {
    world.flash.t -= dt;
    if (world.flash.t <= 0) world.flash = null;
  }
}

export function drawFx(ctx, world) {
  if (world.flash) {
    const f = world.flash;
    const k = 1 - f.t / f.max;
    ctx.save();
    ctx.globalAlpha = (1 - k) * 0.85;
    ctx.strokeStyle = '#ffb13e';
    ctx.lineWidth = 10 * (1 - k) + 2;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 20 + k * 260, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = (1 - k) * 0.5;
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.arc(f.x, f.y, 14 + k * 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const c of world.confetti) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, c.life * 1.4);
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
