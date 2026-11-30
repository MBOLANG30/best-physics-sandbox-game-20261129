// Tinkerfall Yard — the three scored goals.
// Each goal watches the live world and awards 1–3 stars when its
// condition holds; stars feed the total score shown in the HUD.

import { CFG } from './config.js';

export class Goals {
  constructor() {
    this.state = {};
    for (const g of CFG.GOALS) {
      this.state[g.id] = { done: false, stars: 0, progress: 0, best: 0 };
    }
    this.totalStars = 0;
    this.score = 0;
    this.justWon = null; // goal id that completed this frame (for fanfare)
  }

  reset() {
    for (const g of CFG.GOALS) {
      this.state[g.id] = { done: false, stars: 0, progress: 0, best: 0 };
    }
    this.totalStars = 0;
    this.score = 0;
    this.justWon = null;
  }

  // carts: array of cart objects { rear, front } from parts.buildCart.
  // crates: particles of target crates, for the launch goal's smash bonus.
  update(world, carts, crates) {
    this.justWon = null;
    // --- Bridge the Gap: a cart's hub crosses the far platform edge ---
    const b = this.state.bridge;
    if (!b.done) {
      for (const c of carts) {
        const x = Math.max(c.rear.hub.x, c.front.hub.x);
        const y = Math.max(c.rear.hub.y, c.front.hub.y);
        // On the ground, not on the bridge deck and not floating in the pond.
        const onGround = y > CFG.GROUND_Y - 90 && y < CFG.GROUND_Y;
        b.progress = Math.min(1, Math.max(0, (x - CFG.CHASM.x0) / (CFG.RIGHT_PLATFORM_X + 120 - CFG.CHASM.x0)));
        if (x > CFG.RIGHT_PLATFORM_X + 120 && onGround) {
          b.done = true;
          b.stars = world.brokenCount === 0 ? 3 : world.brokenCount <= 4 ? 2 : 1;
          this.award('bridge');
        }
      }
    }
    // --- Tower High: tallest live player-built particle above ground ---
    // Only built structure counts: wheels, cart decks, balls and bombs
    // are tagged, so a cart bouncing (or flying) can never fake a tower.
    const t = this.state.tower;
    if (!t.done) {
      let top = CFG.GROUND_Y;
      for (const p of world.liveParticles) {
        if (!p.pinned && !p.part && p.y < top) top = p.y;
      }
      const height = Math.max(0, CFG.GROUND_Y - top);
      t.best = Math.max(t.best, height);
      t.progress = Math.min(1, height / CFG.GOALS[1].target);
      if (height >= CFG.GOALS[1].target) {
        t.done = true;
        t.stars = height >= 640 ? 3 : height >= 540 ? 2 : 1;
        this.award('tower');
      }
    }
    // --- Launch the Cart: a cart hub passes the red flag line ---
    const l = this.state.launch;
    if (!l.done) {
      for (const c of carts) {
        const x = Math.max(c.rear.hub.x, c.front.hub.x);
        const y = Math.max(c.rear.hub.y, c.front.hub.y);
        const onGround = y > CFG.GROUND_Y - 90 && y < CFG.GROUND_Y;
        l.progress = Math.min(1, Math.max(0, x / CFG.TARGET_X));
        if (x > CFG.TARGET_X && onGround) {
          l.done = true;
          // Bonus star if the flight also smashed a target crate.
          const smashed = crates.some((ps) => ps.every((p) => p.dead));
          l.stars = smashed ? 3 : 2;
          this.award('launch');
        }
      }
    }
    // --- Splash Down: balls floating on the pond in the chasm ---
    const s = this.state.splash;
    if (!s.done) {
      let floating = 0;
      for (const b of world.balls) {
        const p = b.p;
        // Only balls that actually float count: rubber (buoy 1.43) and
        // wood (1.0) hover or bob at the surface; metal and stone sink
        // straight through the range and must not trigger the goal.
        if (!p.dead && (p.buoy ?? 1) >= 1 && p.x > CFG.WATER.x0 && p.x < CFG.WATER.x1
          && p.y > CFG.WATER.y - 15 && p.y < CFG.WATER.y + 110) floating++;
      }
      const target = CFG.GOALS.find((g) => g.id === 'splash').target;
      s.progress = Math.min(1, floating / target);
      if (floating >= target) {
        s.done = true;
        s.stars = floating >= 3 ? 3 : 2;
        this.award('splash');
      }
    }
  }

  award(id) {
    const g = this.state[id];
    this.totalStars += g.stars;
    this.score += g.stars * 100;
    this.justWon = id;
  }

  get doneCount() {
    return CFG.GOALS.filter((g) => this.state[g.id].done).length;
  }
}
