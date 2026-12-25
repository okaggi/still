// Headless physics checks. `npm test` runs every section in parallel; pass section names to run only those.
const want = process.argv.slice(2);
if (!want.length) {
  const { spawn } = require('child_process'); let bad = 0, left = 0;
  for (const s of ['shapes', 'settle', 'towers0a', 'towers0b', 'towers1a', 'towers1b', 'towers2a', 'towers2b', 'balance', 'launch', 'drop', 'undo', 'perf']) {
    left++; let out = ''; const c = spawn(process.execPath, [__filename, s]);
    c.stdout.on('data', d => out += d); c.stderr.on('data', d => out += d);
    c.on('close', code => { process.stdout.write(s + '\n' + out); if (code) bad++; if (!--left) { console.log(bad ? bad + ' sections failed' : 'all passed'); process.exit(bad ? 1 : 0); } });
  }
  return;
}
const on = s => want.includes(s);
globalThis.Matter = require('../vendor/matter.min.js');
require('../js/stones.js'); require('../js/physics.js');
const { World, makeStone, STEP, rng } = Still, { Body } = Matter;
let fail = 0; const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fail++; };
const run = (w, n) => { let k = 0; while (!w.still && k < n) { w.step(); k++; } return k; };

if (on('shapes')) { let conv = true, area = 0, verts = [], off = 0, broad = 1e9;
  for (let s = 1; s <= 600; s++) {
    const st = makeStone(s, s % 6), p = st.poly, w = new World(), b = w.makeBody(st, 0, 0, 0);
    for (let i = 0; i < p.length; i++) { const a = p[i], c = p[(i + 1) % p.length], d = p[(i + 2) % p.length]; if ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x) <= 0) conv = false; }
    area = Math.max(area, Math.abs(b.area - st.area) / st.area); verts.push(p.length);
    p.forEach((q, i) => { off = Math.max(off, Math.min(...b.vertices.map(v => Math.hypot(v.x - q.x, v.y - q.y)))); });
  }
  { let sharp = 0; for (let s = 1; s <= 600; s++) { const p = makeStone(s, s % 6).poly; p.forEach((a, i) => { const b = p[(i + 1) % p.length], c = p[(i + 2) % p.length], d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x); sharp = Math.max(sharp, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 57.3); }); }
    ok(sharp < 50, `no sharp corners (steepest turn ${sharp.toFixed(0)}°)`); }
  ok(conv, '600 stones are strictly convex'); ok(area < 1e-6 && off < 1e-6, `drawn outline = collision body (max offset ${off.toExponential(1)} px)`);
  console.log('         vertices', Math.min(...verts), '-', Math.max(...verts)); }

if (on('settle')) { let still = 0, steps = [], drift = 0, N = 60;
  for (let s = 0; s < N; s++) { const w = new World(), st = makeStone(1000 + s, s % 5), b = w.add(st, 0, -st.maxY - 40, 0); const k = run(w, 1500); if (w.still) still++; steps.push(k); drift = Math.max(drift, Math.abs(b.position.x)); }
  ok(still === N, `${still}/${N} single stones settle; slowest ${((Math.max(...steps) - 480) / 120).toFixed(1)}s, max sideways drift ${drift.toFixed(1)}px`); }

// A patient builder: tries a few positions/rotations by simulation and keeps the first that holds.
function build(seed, count, kinds) {
  const r = rng(seed), w = new World(); let placed = 0, peak = 0;
  for (let n = 0; n < count; n++) {
    const st = makeStone(seed * 100 + n, kinds[n % kinds.length]); let done = false; const snap = w.snapshot(), h0 = w.height();
    for (let t = 0; t < 14 && !done; t++) {
      const top = w.stones.length ? w.stones.reduce((a, b) => a.bounds.min.y < b.bounds.min.y ? a : b) : null;
      const b = w.makeBody(st, 0, 0, (r() - 0.5) * 0.5);
      w.settleHeld(b, (top ? top.position.x : 0) + (r() - 0.5) * 30, -h0 - 90); const d = w.dropDistance(b);
      const live = w.add(st, b.position.x, b.position.y + Math.max(0, d - 3), b.angle);
      let k = 0; while (!w.still && k++ < 2100) { w.step(); for (const q of w.stones) if (!q.sunk) peak = Math.max(peak, q.speed); }
      if (w.still && w.height() > h0 + 25 && w.stones.length === snap.length + 1) { done = true; placed++; } else w.restore(snap);
    }
    if (!done) break;
  }
  return { w, placed, peak };
}

for (const [i, [name, kinds]] of [['slabs and loaves', [0, 1]], ['mixed', [0, 1, 2, 3, 4]], ['with standing stones', [1, 5, 0, 3]]].entries()) {
    const half = on('towers' + i + 'a') ? [1, 2, 3, 4, 5] : on('towers' + i + 'b') ? [6, 7, 8, 9, 10] : null; if (!half) continue;
    const got = []; let hold = true, move = 0, late = 0;
    for (const s of half) {
      const { w, placed } = build(s, i === 2 ? 5 : 8, kinds); got.push(placed);
      // The game stops simulating once all is still, and each new stone wakes it for about 3 s.
      // So: strict for 5 s awake; then kept awake for 20 s, far beyond play, it may sway but must not lose a stone.
      const p0 = w.stones.map(b => [b.position.x, b.position.y, b.angle]);
      const far = () => Math.max(0, ...w.stones.map((b, i) => Math.hypot(b.position.x - p0[i][0], b.position.y - p0[i][1])));
      for (let i = 0; i < 600; i++) { w.wake(); w.step(); } move = Math.max(move, far());
      for (let i = 0; i < 1800; i++) { w.wake(); w.step(); } late = Math.max(late, far());
      if (w.stones.length < placed) hold = false;
    }
    console.log('         ' + name + ': stones placed', got.join(' '));
    ok(hold && move < 3, `${name}: steady for 5 s (max ${move.toFixed(2)}px), nothing lost in 20 s (sway ${late.toFixed(1)}px)`);
  }

if (on('balance')) { const slab = makeStone(5, 0), box = makeStone(9, 1); let fell = 0, stay = 0;
  for (const side of [-1, 1]) {
    for (const [frac, expectFall] of [[0.25, false], [0.75, true]]) {
      const w = new World(); w.add(box, 0, -box.maxY - 1, 0); run(w, 900);
      const b = w.stones[0], half = (b.bounds.max.x - b.bounds.min.x) / 2, x = b.position.x + side * half * frac * (expectFall ? 1.5 : 1);
      const h = w.makeBody(slab, 0, 0, 0); w.settleHeld(h, x, b.bounds.min.y - 80); const d = w.dropDistance(h);
      const s = w.add(slab, x, h.position.y + d - 1, 0); run(w, 2400);
      const on = Math.abs(s.angle) < 0.2 && s.position.y < -box.maxY; if (expectFall && !on) fell++; if (!expectFall && on) stay++;
    } }
  ok(stay === 2, 'supported stones stay'); ok(fell === 2, 'overhanging stones topple'); }

if (on('launch')) { let worst = 0, bounce = 0;
  for (let s = 0; s < 40; s++) {
    const { w } = s < 6 ? build(s + 20, 5, [0, 1, 3]) : { w: new World() }; if (s >= 6) { w.add(makeStone(s, 0), 0, -40, 0); run(w, 900); }
    const st = makeStone(300 + s, s % 6), h = w.makeBody(st, 0, 0, s); const r = rng(s);
    // Shove the held stone straight through the pile, then let go.
    w.settleHeld(h, (r() - 0.5) * 120, -r() * w.height()); if (w.overlaps(h)) worst = 99;
    const e0 = Math.min(...w.stones.map(b => b.bounds.min.y), h.bounds.min.y); w.add(st, h.position.x, h.position.y, h.angle);
    for (let i = 0; i < 700 && !w.still; i++) { w.step(); for (const b of w.stones) bounce = Math.max(bounce, e0 - b.bounds.min.y); }
  }
  ok(worst < 1, 'a held stone never overlaps the sculpture'); ok(bounce < 40, `nothing rises after release (max ${bounce.toFixed(1)}px, tipping included)`); }

if (on('drop')) { let max = 0; for (let s = 0; s < 30; s++) { const w = new World(), st = makeStone(50 + s, s % 5), b = w.add(st, 0, -600, 0.2 * (s % 3)); let hit = false, low = -1e9; for (let i = 0; i < 1200 && !w.still; i++) { w.step(); if (!hit && b.bounds.max.y > -1) { hit = true; } if (hit) { low = Math.max(low, b.bounds.max.y); max = Math.max(max, low - b.bounds.max.y); } } }
  ok(max < 14, `rebound from 1.2 m is ${max.toFixed(1)}px`); }

if (on('undo')) { // place a stone, let it disturb things, undo: the sculpture must be exactly as it was, and stay so
  let max = 0; for (let s = 1; s <= 5; s++) { const { w } = build(s, 6, [1, 0, 4, 3]), snap = w.snapshot(); w.add(makeStone(s, 4), 40, -w.height() - 90, 1); run(w, 900); w.restore(snap); w.wake(); for (let i = 0; i < 1200; i++) { w.wake(); w.step(); }
    if (w.stones.length !== snap.length) max = 999; w.stones.forEach((b, i) => max = Math.max(max, Math.hypot(b.position.x - snap[i].x, b.position.y - snap[i].y))); }
  // The pose is restored exactly; when next woken, rebuilt contacts may re-seat by a pixel or two, but nothing may fall.
  ok(max < 3, `undo returns the sculpture intact; movement in the next 10 s ${max.toFixed(2)}px`); }

if (on('perf')) { const { w } = build(3, 10, [0, 1, 3]); const t = process.hrtime.bigint(); for (let i = 0; i < 1200; i++) { w.wake(); w.step(); } console.log('perf   ', (Number(process.hrtime.bigint() - t) / 1e6 / 1200).toFixed(3), 'ms per step,', w.stones.length, 'stones'); }
process.exit(fail ? 1 : 0);
