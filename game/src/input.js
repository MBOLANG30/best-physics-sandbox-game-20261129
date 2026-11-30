// Tinkerfall Yard — mouse, touch and keyboard input.
// Drag to stretch beams and ropes, click to spawn parts, grab any part
// and throw it, wheel to zoom, drag empty space to pan the camera.

import { CFG } from './config.js';
import { buildBeam, buildBlock, buildRope, buildSpring, pinParticle, unpinParticle } from './parts.js';

export class Input {
  constructor(game) {
    this.game = game; // { world, camera, tool, material, sound, pushUndo, ... }
    this.mouse = { x: 0, y: 0, wx: 0, wy: 0, down: false, button: 0 };
    this.drag = null; // { kind, x0, y0, moved }
    this.grab = null; // { p, ox, oy } — particle held by the mouse spring
    this.ghostAngle = 0;
    this.keys = new Set();
  }

  attach(canvas) {
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointerleave', () => this.onUp(null));
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
  }

  toWorld(e) {
    const rect = this.game.canvas.getBoundingClientRect();
    const sx = (e.clientX - rect.left) * (this.game.canvas.width / rect.width);
    const sy = (e.clientY - rect.top) * (this.game.canvas.height / rect.height);
    const cam = this.game.camera;
    return {
      x: (sx - cam.ox) / cam.zoom + cam.x,
      y: (sy - cam.oy) / cam.zoom + cam.y,
      sx, sy,
    };
  }

  snap(v) { return Math.round(v / CFG.SNAP) * CFG.SNAP; }

  nearestParticle(wx, wy, maxDist = 34) {
    let best = null, bd = maxDist;
    for (const p of this.game.world.liveParticles) {
      if (p.pinned) continue;
      const d = Math.hypot(p.x - wx, p.y - wy);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  nearestParticleAny(wx, wy, maxDist = 40) {
    // Like nearestParticle but pinned particles count too (for the Pin tool).
    let best = null, bd = maxDist;
    for (const p of this.game.world.liveParticles) {
      const d = Math.hypot(p.x - wx, p.y - wy);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  onDown(e) {
    const g = this.game;
    g.sound.ensure();
    const w = this.toWorld(e);
    this.mouse.down = true;
    this.mouse.button = e.button;
    this.mouse.x = w.sx; this.mouse.y = w.sy;
    this.mouse.wx = w.x; this.mouse.wy = w.y;
    if (e.button === 2 || e.button === 1) { // right/middle: pan camera
      this.drag = { kind: 'pan', sx: w.sx, sy: w.sy, cx: g.camera.x, cy: g.camera.y };
      return;
    }
    const tool = g.tool;
    if (tool === 'pin') {
      // Anchor (or free) the nearest part — lets players hang bridges
      // and swings from mid-air. Radius 60: a block's corners sit ~51 px
      // from its centre, so a click on the block itself must still find one.
      const p = this.nearestParticleAny(w.x, w.y, 60);
      if (p) {
        g.pushUndo();
        if (p.pinned) unpinParticle(p);
        else pinParticle(p);
        g.sound.click();
      }
      return;
    }
    if (tool === 'beam' || tool === 'rope' || tool === 'spring') {
      this.drag = { kind: tool, x0: this.snap(w.x), y0: this.snap(w.y), x1: w.x, y1: w.y, moved: false };
      return;
    }
    if (tool === 'erase') {
      this.drag = { kind: 'erase', x0: w.x, y0: w.y };
      this.eraseAt(w.x, w.y);
      return;
    }
    if (tool === 'block' || tool === 'wheel' || tool === 'ball' || tool === 'bomb') {
      g.pushUndo();
      this.spawnAt(tool, this.snap(w.x), this.snap(w.y));
      g.sound.place();
      return;
    }
    // No tool / grab: pick up a particle to throw, else pan.
    const p = this.nearestParticle(w.x, w.y, 40);
    if (p) {
      this.grab = { p, ox: w.x - p.x, oy: w.y - p.y };
    } else {
      this.drag = { kind: 'pan', sx: w.sx, sy: w.sy, cx: g.camera.x, cy: g.camera.y };
    }
  }

  onMove(e) {
    const w = this.toWorld(e);
    this.mouse.x = w.sx; this.mouse.y = w.sy;
    this.mouse.wx = w.x; this.mouse.wy = w.y;
    if (this.drag?.kind === 'pan') {
      const cam = this.game.camera;
      cam.x = this.drag.cx - (w.sx - this.drag.sx) / cam.zoom;
      cam.y = this.drag.cy - (w.sy - this.drag.sy) / cam.zoom;
      return;
    }
    if (this.drag && (this.drag.kind === 'beam' || this.drag.kind === 'rope' || this.drag.kind === 'spring')) {
      this.drag.x1 = w.x; this.drag.y1 = w.y;
      this.drag.moved = Math.hypot(w.x - this.drag.x0, w.y - this.drag.y0) > 14;
      return;
    }
    if (this.drag?.kind === 'erase') {
      this.eraseAt(w.x, w.y);
    }
  }

  onUp(e) {
    if (!this.mouse.down && !this.drag && !this.grab) return;
    this.mouse.down = false;
    const g = this.game;
    if (this.grab) {
      // Throw: fling the held particle by its recent motion.
      const p = this.grab.p;
      const vx = (p.x - p.ox) * 0.9, vy = (p.y - p.oy) * 0.9;
      p.ox = p.x - vx * CFG.DT * 8;
      p.oy = p.y - vy * CFG.DT * 8;
      this.grab = null;
      return;
    }
    if (this.drag && (this.drag.kind === 'beam' || this.drag.kind === 'rope' || this.drag.kind === 'spring')) {
      const d = this.drag;
      if (d.moved) {
        g.pushUndo();
        const x1 = d.x0, y1 = d.y0;
        const x2 = this.snap(d.x1), y2 = this.snap(d.y1);
        if (d.kind === 'beam') {
          buildBeam(g.world, x1, y1, x2, y2, g.material);
        } else if (d.kind === 'spring') {
          buildSpring(g.world, x1, y1, x2, y2, g.material);
        } else {
          const ps = buildRope(g.world, x1, y1, x2, y2);
          // Anchor the rope's start point so it hangs from where you began.
          pinParticle(ps[0]);
        }
        g.sound.place();
      }
    }
    this.drag = null;
  }

  onWheel(e) {
    e.preventDefault();
    const cam = this.game.camera;
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nz = Math.min(2.2, Math.max(0.35, cam.zoom * factor));
    // Zoom towards the cursor: keep the world point under it fixed.
    const w = this.toWorld(e);
    cam.x = w.x - (w.x - cam.x) * (cam.zoom / nz);
    cam.y = w.y - (w.y - cam.y) * (cam.zoom / nz);
    cam.zoom = nz;
  }

  eraseAt(wx, wy) {
    const g = this.game;
    const R = 46;
    let hit = false;
    for (const p of g.world.liveParticles) {
      if (Math.hypot(p.x - wx, p.y - wy) < R) {
        p.dead = true;
        hit = true;
      }
    }
    for (const l of g.world.liveLinks) {
      const mx = (l.a.x + l.b.x) / 2, my = (l.a.y + l.b.y) / 2;
      if (Math.hypot(mx - wx, my - wy) < R) { l.dead = true; hit = true; }
    }
    if (hit) g.sound.snap();
  }

  spawnAt(tool, x, y) {
    const g = this.game;
    const w = g.world;
    if (tool === 'block') buildBlock(w, x, y, 64, 64, this.ghostAngle, g.material);
    else if (tool === 'wheel') w.addWheel(x, y, 34, true);
    else if (tool === 'ball') w.addBall(x, y, 16, 'rubber');
    else if (tool === 'bomb') w.addBomb(x, y);
  }

  onKey(e, down) {
    const g = this.game;
    if (down) {
      if (e.code === CFG.KEYS.pause) { g.togglePause(); e.preventDefault(); }
      else if (e.code === CFG.KEYS.gravity) { g.cycleGravity(); }
      else if (e.code === CFG.KEYS.reset) { g.resetWorld(); }
      else if (e.code === CFG.KEYS.delete) { g.clearWorld(); }
      else if (e.code === CFG.KEYS.undo && (e.ctrlKey || e.metaKey)) { g.undo(); e.preventDefault(); }
      else if (e.code === CFG.KEYS.wind) { g.cycleWind(); }
      else if (e.code === CFG.KEYS.rotateL) { this.ghostAngle -= Math.PI / 12; }
      else if (e.code === CFG.KEYS.rotateR) { this.ghostAngle += Math.PI / 12; }
      else if (e.code === 'Digit1') g.setTool('beam');
      else if (e.code === 'Digit2') g.setTool('block');
      else if (e.code === 'Digit3') g.setTool('wheel');
      else if (e.code === 'Digit4') g.setTool('rope');
      else if (e.code === 'Digit5') g.setTool('spring');
      else if (e.code === 'Digit6') g.setTool('pin');
      else if (e.code === 'Digit7') g.setTool('ball');
      else if (e.code === 'Digit8') g.setTool('bomb');
      else if (e.code === 'Digit9') g.setTool('erase');
      else if (e.code === 'KeyC') { g.spawnCart(); }
      this.keys.add(e.code);
    } else {
      this.keys.delete(e.code);
    }
  }

  // Called every frame: mouse spring for a grabbed particle, camera keys.
  update(dt) {
    const g = this.game;
    if (this.grab && !this.grab.p.dead) {
      const p = this.grab.p;
      const tx = this.mouse.wx - this.grab.ox;
      const ty = this.mouse.wy - this.grab.oy;
      // Strong spring towards the cursor; verlet velocity comes free.
      p.x += (tx - p.x) * 0.55;
      p.y += (ty - p.y) * 0.55;
    }
    const cam = g.camera;
    const pan = 520 * dt;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) cam.x -= pan;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) cam.x += pan;
    if (this.keys.has('ArrowUp')) cam.y -= pan;
    if (this.keys.has('ArrowDown')) cam.y += pan;
  }
}
