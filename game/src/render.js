// Tinkerfall Yard — canvas renderer.
// Sky, hills, textured ground, stressed beams that blush red before they
// snap, wood grain, riveted metal, spinning wheels, ropes, debris, ghosts.

import { CFG } from './config.js';
import { WATER, bubbleLayout, surfacePoints } from './water.js';
import { drawFx } from './fx.js';

function stressColor(link) {
  if (link.breakAt === Infinity) return null;
  const s = Math.min(1, link.stress / link.breakAt);
  if (s < 0.45) return null;
  if (s < 0.75) return `rgba(245, 179, 1, ${0.35 + s * 0.4})`; // amber warning
  return `rgba(229, 72, 77, ${0.45 + s * 0.5})`; // red: about to snap
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.clouds = [];
    for (let i = 0; i < 9; i++) {
      this.clouds.push({ x: (i * 311) % CFG.WORLD_W, y: 60 + (i * 53) % 170, s: 0.7 + (i % 3) * 0.35, v: 6 + (i % 4) * 3 });
    }
  }

  draw(game, dt) {
    const { ctx, canvas } = this;
    const W = canvas.width, H = canvas.height;
    const cam = game.camera;
    const shakeX = game.world.shake ? (Math.random() - 0.5) * game.world.shake : 0;
    const shakeY = game.world.shake ? (Math.random() - 0.5) * game.world.shake : 0;

    // --- sky ---
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, CFG.COLORS.skyTop);
    sky.addColorStop(0.55, CFG.COLORS.skyMid);
    sky.addColorStop(1, CFG.COLORS.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(shakeX, shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(cam.ox / cam.zoom - cam.x, cam.oy / cam.zoom - cam.y);

    // Sun + drifting clouds (parallax-lite: they live in world space).
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(2150, 110, 52, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(2150, 110, 38, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const c of this.clouds) {
      c.x += c.v * dt;
      if (c.x > CFG.WORLD_W + 200) c.x = -200;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 70 * c.s, 20 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + 44 * c.s, c.y + 6, 46 * c.s, 15 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hills.
    ctx.fillStyle = CFG.COLORS.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, CFG.GROUND_Y);
    for (let x = 0; x <= CFG.WORLD_W; x += 130) {
      ctx.quadraticCurveTo(x + 65, CFG.GROUND_Y - 150 - ((x / 130) % 3) * 26, x + 130, CFG.GROUND_Y);
    }
    ctx.lineTo(CFG.WORLD_W, CFG.GROUND_Y);
    ctx.closePath(); ctx.fill();

    this.drawGround(game);
    this.drawWater(game);
    this.drawFlags(game);
    this.drawLinks(game);
    this.drawPins(game);
    this.drawWheels(game);
    this.drawBalls(game);
    this.drawBombs(game);
    this.drawDebris(game);
    this.drawGhost(game);
    drawFx(ctx, game.world);
    ctx.restore();

    // Vignette for depth.
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(20,30,50,0.18)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  drawGround(game) {
    const { ctx } = this;
    const gy = CFG.GROUND_Y;
    const { x0, x1 } = CFG.CHASM;
    // Dirt body with grass cap, split by the chasm.
    for (const [ax, bx] of [[0, x0], [x1, CFG.WORLD_W]]) {
      ctx.fillStyle = CFG.COLORS.dirt;
      ctx.fillRect(ax, gy, bx - ax, 400);
      ctx.fillStyle = CFG.COLORS.dirtDark;
      for (let x = ax + 12; x < bx; x += 46) {
        ctx.fillRect(x, gy + 26 + ((x * 7) % 40), 20, 8);
        ctx.fillRect(x + 8, gy + 70 + ((x * 13) % 60), 14, 6);
      }
      ctx.fillStyle = CFG.COLORS.grass;
      ctx.fillRect(ax, gy - 6, bx - ax, 14);
      ctx.fillStyle = '#6fbf5e';
      for (let x = ax + 8; x < bx; x += 26) {
        ctx.beginPath();
        ctx.moveTo(x, gy - 6); ctx.lineTo(x + 5, gy - 16); ctx.lineTo(x + 10, gy - 6);
        ctx.closePath(); ctx.fill();
      }
      // Cliff faces inside the chasm.
      ctx.fillStyle = '#6b4426';
      ctx.fillRect(ax === 0 ? x0 - 4 : x1, gy, 4, 200);
    }
    // Chasm depth: dark pit with faint glow at the bottom.
    const pit = ctx.createLinearGradient(0, gy, 0, gy + 260);
    pit.addColorStop(0, '#2c1c10');
    pit.addColorStop(1, '#120b06');
    ctx.fillStyle = pit;
    ctx.fillRect(x0, gy, x1 - x0, 260);
  }

  drawWater(game) {
    const { ctx } = this;
    const t = game.world.time;
    const floor = CFG.GROUND_Y + 260;
    // Body: deep blue fading darker with depth.
    const body = ctx.createLinearGradient(0, WATER.y, 0, floor);
    body.addColorStop(0, 'rgba(79, 159, 216, 0.82)');
    body.addColorStop(1, 'rgba(18, 64, 110, 0.92)');
    ctx.fillStyle = body;
    ctx.beginPath();
    const surf = surfacePoints(t);
    ctx.moveTo(WATER.x0, surf[0][1]);
    for (const [x, y] of surf) ctx.lineTo(x, y);
    ctx.lineTo(WATER.x1, floor);
    ctx.lineTo(WATER.x0, floor);
    ctx.closePath();
    ctx.fill();
    // Bright surface line.
    ctx.strokeStyle = 'rgba(207, 234, 255, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(surf[0][0], surf[0][1]);
    for (const [x, y] of surf) ctx.lineTo(x, y);
    ctx.stroke();
    // Rising bubbles.
    ctx.fillStyle = 'rgba(207, 234, 255, 0.55)';
    for (const b of bubbleLayout(t)) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawPins(game) {
    const { ctx } = this;
    // Anchored particles wear a small anchor mark so pins are visible.
    for (const p of game.world.liveParticles) {
      if (!p.pinned) continue;
      ctx.strokeStyle = '#20303f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x - 4, p.y);
      ctx.lineTo(p.x + 4, p.y);
      ctx.moveTo(p.x, p.y - 4);
      ctx.lineTo(p.x, p.y + 4);
      ctx.stroke();
    }
  }

  drawFlags(game) {
    const { ctx } = this;
    // Launch goal flag at TARGET_X.
    const fx = CFG.TARGET_X, fy = CFG.GROUND_Y;
    ctx.strokeStyle = '#3a2c1c';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 150); ctx.stroke();
    ctx.fillStyle = CFG.COLORS.flag;
    ctx.beginPath();
    ctx.moveTo(fx, fy - 150); ctx.lineTo(fx + 64, fy - 132); ctx.lineTo(fx, fy - 114);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('FINISH', fx - 6, fy - 162);
    // Start flag on the left bank.
    ctx.fillStyle = '#2f7d32';
    ctx.beginPath();
    ctx.moveTo(60, CFG.GROUND_Y - 150); ctx.lineTo(124, CFG.GROUND_Y - 132); ctx.lineTo(60, CFG.GROUND_Y - 114);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3a2c1c';
    ctx.beginPath(); ctx.moveTo(60, CFG.GROUND_Y); ctx.lineTo(60, CFG.GROUND_Y - 150); ctx.stroke();
  }

  drawLinks(game) {
    const { ctx } = this;
    for (const l of game.world.liveLinks) {
      const m = CFG.MATERIALS[l.mat] ?? CFG.MATERIALS.wood;
      const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      if (l.kind === 'rope') {
        ctx.strokeStyle = '#4a3b28';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(l.a.x, l.a.y); ctx.lineTo(l.b.x, l.b.y); ctx.stroke();
        continue;
      }
      const wdt = l.mat === 'metal' ? 9 : 12;
      if (l.kind === 'spring') {
        // Coil: a zigzag between the endpoints, stretched by the spring.
        const coils = 5;
        ctx.strokeStyle = '#c8cfdb';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(l.a.x, l.a.y);
        for (let i = 1; i < coils * 2; i++) {
          const t = i / (coils * 2);
          const off = (i % 2 === 0 ? 0 : (i % 4 === 1 ? 1 : -1)) * 7;
          ctx.lineTo(l.a.x + dx * t + nx * off, l.a.y + dy * t + ny * off);
        }
        ctx.lineTo(l.b.x, l.b.y);
        ctx.stroke();
        continue;
      }
      // Soft shadow under the beam.
      ctx.strokeStyle = 'rgba(0,0,0,0.14)';
      ctx.lineWidth = wdt + 3;
      ctx.beginPath(); ctx.moveTo(l.a.x + 3, l.a.y + 5); ctx.lineTo(l.b.x + 3, l.b.y + 5); ctx.stroke();
      // Body.
      ctx.strokeStyle = m.color;
      ctx.lineWidth = wdt;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(l.a.x, l.a.y); ctx.lineTo(l.b.x, l.b.y); ctx.stroke();
      // Grain: a lighter line along the beam.
      ctx.strokeStyle = m.light;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(l.a.x + nx * 2, l.a.y + ny * 2);
      ctx.lineTo(l.b.x + nx * 2, l.b.y + ny * 2);
      ctx.stroke();
      // Metal rivets at the joints.
      if (l.mat === 'metal') {
        ctx.fillStyle = '#d7e0ee';
        for (const p of [l.a, l.b]) {
          ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      // Stress glow: amber, then red, as the link nears its break strain.
      const sc = stressColor(l);
      if (sc) {
        ctx.strokeStyle = sc;
        ctx.lineWidth = wdt + 5;
        ctx.beginPath(); ctx.moveTo(l.a.x, l.a.y); ctx.lineTo(l.b.x, l.b.y); ctx.stroke();
      }
      // Joint bolts.
      ctx.fillStyle = m.dark;
      for (const p of [l.a, l.b]) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawWheels(game) {
    const { ctx } = this;
    for (const wh of game.world.wheels) {
      if (wh.hub.dead) continue;
      const { x, y } = wh.hub;
      // Tire.
      ctx.fillStyle = '#262322';
      ctx.beginPath(); ctx.arc(x, y, wh.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3e3a38';
      ctx.beginPath(); ctx.arc(x, y, wh.r - 6, 0, Math.PI * 2); ctx.fill();
      // Tread marks.
      ctx.strokeStyle = '#171412';
      ctx.lineWidth = 4;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + game.world.time * wh.speed * wh.dir * 0.4;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * (wh.r - 2), y + Math.sin(a) * (wh.r - 2));
        ctx.lineTo(x + Math.cos(a) * wh.r, y + Math.sin(a) * wh.r);
        ctx.stroke();
      }
      // Spokes from rim particles.
      ctx.strokeStyle = '#8a93a6';
      ctx.lineWidth = 4;
      for (const p of wh.rim) {
        if (p.dead) continue;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      // Hub + motor dot.
      ctx.fillStyle = '#c8cfdb';
      ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = wh.motor ? '#f5b301' : '#55627a';
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawBalls(game) {
    const { ctx } = this;
    for (const b of game.world.balls) {
      if (b.p.dead) continue;
      const m = CFG.MATERIALS[b.mat] ?? CFG.MATERIALS.rubber;
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.beginPath(); ctx.ellipse(b.p.x, CFG.GROUND_Y + 4, b.r * 0.9, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.arc(b.p.x, b.p.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = m.light;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.p.x, b.p.y, b.r - 3, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = m.light;
      ctx.beginPath(); ctx.arc(b.p.x - b.r * 0.3, b.p.y - b.r * 0.3, b.r * 0.22, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawBombs(game) {
    const { ctx } = this;
    for (const b of game.world.bombs) {
      if (b.p.dead) continue;
      const flick = Math.sin(game.world.time * 22) > 0;
      ctx.fillStyle = '#1d1a18';
      ctx.beginPath(); ctx.arc(b.p.x, b.p.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff5d2e';
      ctx.beginPath(); ctx.arc(b.p.x + 4, b.p.y - 5, 3, 0, Math.PI * 2); ctx.fill();
      // Fuse spark, brighter as the fuse runs out.
      ctx.fillStyle = b.fuse < 0.7 ? '#ff2e2e' : '#ffd23e';
      ctx.beginPath();
      ctx.arc(b.p.x + 8 + (flick ? 2 : -1), b.p.y - 12, b.fuse < 0.7 ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.fuse.toFixed(1), b.p.x, b.p.y + 4);
      ctx.textAlign = 'left';
    }
  }

  drawDebris(game) {
    const { ctx } = this;
    for (const d of game.world.debris) {
      ctx.globalAlpha = Math.min(1, d.life * 1.6);
      ctx.fillStyle = d.color;
      ctx.fillRect(d.x - d.size / 2, d.y - d.size / 2, d.size, d.size);
    }
    ctx.globalAlpha = 1;
  }

  drawGhost(game) {
    const { ctx } = this;
    const inp = game.input;
    if (!inp || !inp.drag) return;
    const d = inp.drag;
    if (d.kind !== 'beam' && d.kind !== 'rope' && d.kind !== 'spring') return;
    const x2 = inp.snap(d.x1), y2 = inp.snap(d.y1);
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = d.kind === 'rope' ? '#4a3b28' : d.kind === 'spring' ? '#c8cfdb' : CFG.MATERIALS[game.material].color;
    ctx.lineWidth = d.kind === 'rope' || d.kind === 'spring' ? 3 : 10;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(d.x0, d.y0); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#2f7d32';
    ctx.beginPath(); ctx.arc(d.x0, d.y0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x2, y2, 5, 0, Math.PI * 2); ctx.fill();
    const len = Math.hypot(x2 - d.x0, y2 - d.y0);
    ctx.fillStyle = '#20303f';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`${Math.round(len)} px`, (d.x0 + x2) / 2 + 10, (d.y0 + y2) / 2 - 10);
    ctx.restore();
  }
}
