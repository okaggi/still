/* The physical world: Matter.js bodies, careful stepping, and stillness.
   Units: 5 world px = 1 cm. y grows downward; the top of the plinth is y = 0. */
(function (root) {
  const Still = root.Still = root.Still || {};
  const M = root.Matter, { Engine, Body, Bodies, Composite, Events, Collision, Vertices, Bounds, Sleeping } = M;

  const WATER_Y = 74;           // waterline in world units
  const STEP = 1000 / 120;      // fixed physics step, two per 60 Hz frame
  const GRAVITY = 0.00092;      // px per ms²
  const REST = 0.03;             // rolling resistance per step
  const SLOP = 1;                 // sub-pixel contact depth: keeps both ends of a flat face touching, so nothing flickers
  const PROOF = 480;              // steps, 4 s
  const MAX_SPEED = 16, MAX_SPIN = 0.16;

  // The boulder everything rests on. Convex, a little uneven, flat enough to build upon.
  const PLINTH = Still.hull([[0, 40], [0, 26], [0, 13]].reduce((p, c) => Still.soften(p, c[1]), Still.hull([
    [-352, 300], [-346, 150], [-334, 88], [-308, 44], [-262, 15], [-205, 2.5], [-140, 0], [120, 0], [192, 2],
    [250, 13], [304, 44], [334, 90], [348, 160], [352, 300]
  ].map(p => ({ x: p[0], y: p[1] })))));

  class World {
    constructor() {
      this.engine = Engine.create({ positionIterations: 18, velocityIterations: 14, constraintIterations: 1 });
      /* Matter integrates gravity into positions before it solves contacts, so on any sloped
         contact a resting stone creeps by g·dt²·sin(slope) every step, forever. Adding gravity
         to the velocity after collision detection and before the solver lets friction cancel
         it before anything moves: resting stones truly rest. */
      this.engine.gravity.scale = 0;
      Events.on(this.engine, 'beforeSolve', () => {
        if (this.recall) this.recallForces();
        for (const b of this.stones) {
          // Rolling resistance: rough stone soaks up small rocking. It slows a topple, never stops one.
          const w = b.angle - b.anglePrev, vx = b.position.x - b.positionPrev.x, vy = b.position.y - b.positionPrev.y;
          if (Math.abs(w) < 0.006 && vx * vx + vy * vy < 0.12) {
            b.anglePrev += w * REST; b.positionPrev.x += vx * REST; b.positionPrev.y += vy * REST;
          }
          b.positionPrev.y -= GRAVITY * STEP * STEP;
        }
      });
      const c = Still.centreOf(PLINTH);
      this.plinth = Body.create({ vertices: PLINTH.map(p => ({ ...p })), position: { x: c.x, y: c.y }, isStatic: true, friction: 0.95, frictionStatic: 1.4, restitution: 0, slop: SLOP });
      Composite.add(this.engine.world, this.plinth);
      this.stones = []; this.still = true; this.calm = 0; this.acc = 0; this.nextId = 1;
      this.onHit = null; this.onSplash = null; this.onStill = null;
      Events.on(this.engine, 'collisionStart', e => {
        for (const p of e.pairs) {
          const A = p.bodyA.parent, B = p.bodyB.parent, n = p.collision.normal;
          const v = Math.abs((A.velocity.x - B.velocity.x) * n.x + (A.velocity.y - B.velocity.y) * n.y);
          if (this.onHit && v > 0.12) this.onHit(v, A.isStatic ? B : A, B.isStatic ? A : B);
        }
      });
    }

    makeBody(stone, x, y, angle) {
      const b = Body.create({
        vertices: stone.poly.map(p => ({ ...p })), position: { x, y },
        friction: 0.92, frictionStatic: 1.4, frictionAir: 0.012, restitution: 0, density: 0.0016, slop: SLOP
      });
      Body.setInertia(b, b.inertia * 1.35);   // a touch more reluctance to spin: slower, more readable wobbles
      if (angle) Body.setAngle(b, angle);
      Body.setVelocity(b, { x: 0, y: 0 });
      b.stone = stone;
      return b;
    }

    add(stone, x, y, angle, id) {
      const b = this.makeBody(stone, x, y, angle);
      b.sid = id || this.nextId++;
      this.stones.push(b); Composite.add(this.engine.world, b); this.wake();
      return b;
    }

    remove(b) {
      const i = this.stones.indexOf(b); if (i < 0) return;
      this.stones.splice(i, 1); Composite.remove(this.engine.world, b); this.wake();
    }

    clear() { for (const b of this.stones.slice()) this.remove(b); this.still = true; }

    // World-level stillness: we never freeze a single stone (which would let it hang on a
    // support that is about to fail). Either everything is quiet, or everything is simulated.
    wake() { this.still = false; this.calm = 0; this.proof = null; }

    snapshot() {
      const list = this.stones.filter(b => !b.sunk).map(b => ({ stone: b.stone, x: b.position.x, y: b.position.y, a: b.angle, id: b.sid, push: { ...b.positionImpulse }, verts: b.vertices.map(v => [v.x, v.y]) }));
      list.contacts = [];
      for (const p of this.engine.pairs.list) {
        if (!p.isActive || p.bodyA.sunk || p.bodyB.sunk) continue;
        for (let i = 0; i < p.contactCount; i++) { const c = p.contacts[i]; list.contacts.push([p.bodyA.sid || 0, p.bodyB.sid || 0, c.vertex.body.sid || 0, c.vertex.index, c.normalImpulse, c.tangentImpulse]); }
      }
      return list;
    }

    /* Undo must never disturb a sculpture. A rebuilt body has no memory of the forces that were
       holding it, so the snapshot carries every contact force, and they are handed back to the
       solver on the first step after restoring. */
    restore(list, moving) {
      this.clear();
      for (const s of list) {
        const b = this.add(s.stone, s.x, s.y, s.a, s.id);
        if (s.verts) { b.vertices.forEach((v, i) => { v.x = s.verts[i][0]; v.y = s.verts[i][1]; }); Bounds.update(b.bounds, b.vertices, { x: 0, y: 0 }); b.positionImpulse.x = s.push.x; b.positionImpulse.y = s.push.y; }
      }
      this.recall = list.contacts || null; this.still = !moving || !list.length;
    }

    recallForces() {
      const map = new Map(this.recall.map(c => [c.slice(0, 4).join(), c])); this.recall = null;
      for (const p of this.engine.pairs.list) for (let i = 0; p.isActive && i < p.contactCount; i++) {
        const c = p.contacts[i], A = p.bodyA.sid || 0, B = p.bodyB.sid || 0, v = (c.vertex.body.sid || 0) + ',' + c.vertex.index;
        const m = map.get(A + ',' + B + ',' + v), r = m ? null : map.get(B + ',' + A + ',' + v), k = m || r;
        if (k) { c.normalImpulse = k[4]; c.tangentImpulse = k[5]; }
      }
    }

    advance(ms) {
      if (this.still) { this.acc = 0; return; }
      this.acc = Math.min(this.acc + ms, 50);
      while (this.acc >= STEP) { this.acc -= STEP; this.step(); if (this.still) return; }
      // Proving stillness runs ahead of the clock, a few milliseconds per frame. Nothing visibly moves meanwhile.
      const t = performance.now(); while (this.proof && !this.still && performance.now() - t < 4) this.step();
    }

    step() {
      let quiet = true;
      for (const b of this.stones.slice()) {
        const wet = b.position.y > WATER_Y + 8;
        if (wet && !b.sunk) { b.sunk = true; if (this.onSplash) this.onSplash(b, Math.min(1, b.speed / 9)); }
        if (b.sunk) { b.frictionAir = 0.09; b.depth = (b.depth || 0) + 1; if (b.position.y > WATER_Y + 260 || b.depth > 260) { this.remove(b); continue; } }
        // No launches: solver spikes can never exceed what a natural fall would produce.
        if (b.speed > MAX_SPEED) Body.setVelocity(b, { x: b.velocity.x * MAX_SPEED / b.speed, y: b.velocity.y * MAX_SPEED / b.speed });
        if (b.angularSpeed > MAX_SPIN) Body.setAngularVelocity(b, Math.sign(b.angularVelocity) * MAX_SPIN);
      }
      Engine.update(this.engine, STEP);
      // Still means: over a whole window, no stone has gone anywhere at all.
      if (!this.calm) this.mark = this.stones.map(b => [b.position.x, b.position.y, b.angle * 60]);
      for (let i = 0; i < this.stones.length && quiet; i++) {
        const b = this.stones[i], m = this.mark[i];
        if (!m || Math.abs(b.position.x - m[0]) + Math.abs(b.position.y - m[1]) + Math.abs(b.angle * 60 - m[2]) > 0.03) quiet = false;
      }
      this.calm = quiet ? this.calm + 1 : 0;
      /* Looking still is not the same as being still: a slow topple can creep below any threshold.
         So a quiet sculpture must also last PROOF more steps without drifting before the world stops. */
      const pose = () => this.stones.map(b => [b.position.x, b.position.y]);
      if (!this.proof && this.calm > 110) this.proof = { left: PROOF, from: pose() };
      if (!this.proof) return;
      const from = this.proof.from;
      if (this.stones.some((b, i) => !from[i] || Math.hypot(b.position.x - from[i][0], b.position.y - from[i][1]) > 1.2)) { this.proof = null; this.calm = 0; return; }
      if (--this.proof.left <= 0) {
        this.proof = null;
        for (const b of this.stones) { Body.setVelocity(b, { x: 0, y: 0 }); Body.setAngularVelocity(b, 0); }
        this.still = true; if (this.onStill) this.onStill();
      }
    }

    /* A held stone is a solid thing in the hand: it slides over the sculpture and never
       overlaps it, so letting go can never eject anything. */
    settleHeld(b, x, y) {
      Body.setPosition(b, { x, y });
      const others = [this.plinth, ...this.stones];
      const push = () => {
        let hit = false;
        for (const o of others) {
          if (!Bounds.overlaps(b.bounds, o.bounds)) continue;
          const c = Collision.collides(b, o); if (!c || c.depth < 0.02) continue;
          hit = true;
          const s = (b.position.x - o.position.x) * c.normal.x + (b.position.y - o.position.y) * c.normal.y >= 0 ? 1 : -1;
          Body.setPosition(b, { x: b.position.x + c.normal.x * s * (c.depth + 0.02), y: b.position.y + c.normal.y * s * (c.depth + 0.02) });
        }
        return hit;
      };
      let k = 0; while (push() && ++k < 14);
      if (k >= 14) for (let i = 0; i < 400 && this.overlaps(b); i++) Body.setPosition(b, { x: b.position.x, y: b.position.y - 6 });
      Body.setVelocity(b, { x: 0, y: 0 });
    }

    overlaps(b) {
      for (const o of [this.plinth, ...this.stones]) {
        if (!Bounds.overlaps(b.bounds, o.bounds)) continue;
        const c = Collision.collides(b, o); if (c && c.depth > 0.05) return true;
      }
      return false;
    }

    // How far the held stone would fall before touching something.
    dropDistance(b) {
      const y0 = b.position.y, x = b.position.x; let d = 0;
      const at = v => { Body.setPosition(b, { x, y: y0 + v }); return this.overlaps(b); };
      while (d < 1600 && !at(d + 10) && y0 + d < WATER_Y + 40) d += 10;
      let lo = d, hi = d + 10; for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; at(m) ? hi = m : lo = m; }
      Body.setPosition(b, { x, y: y0 }); Body.setVelocity(b, { x: 0, y: 0 });
      return lo;
    }

    height() { let t = 0; for (const b of this.stones) if (!b.sunk) t = Math.min(t, b.bounds.min.y); return -t; }
  }

  Object.assign(Still, { World, PLINTH, WATER_Y, STEP, CM: 5 });
})(typeof globalThis !== 'undefined' ? globalThis : window);
