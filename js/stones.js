/* Stone geometry and stone surfaces.
   One polygon per stone is the single source of truth: it is the Matter.js
   collision body AND the exact silhouette that the painter fills. */
(function (root) {
  const Still = root.Still = root.Still || {};

  function rng(seed) {                       // mulberry32
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Each kind has a character: proportions, how flat its faces are, and how often the river has worn it fully round.
  const KINDS = [
    { id: 'slab',   name: 'long slab',     w: [176, 224], h: [48, 62],  flat: 0.80, mass: 1, round: 0.85 },
    { id: 'loaf',   name: 'broad loaf',    w: [138, 172], h: [72, 90],  flat: 0.74, mass: 1, round: 0.85 },
    { id: 'wedge',  name: 'leaning wedge', w: [130, 164], h: [66, 86],  flat: 0.74, mass: 1, round: 0.55, tilt: 0.13 },
    { id: 'pebble', name: 'small pebble',  w: [70, 94],   h: [44, 56],  flat: 0.74, mass: 1, round: 1 },
    { id: 'egg',    name: 'round cobble',  w: [92, 114],  h: [80, 96],  flat: 0.78, mass: 1, round: 1 },
    { id: 'tall',   name: 'standing stone', w: [72, 90],  h: [118, 146], flat: 0.80, mass: 1, round: 0.85 }
  ];

  const MINERALS = [
    { id: 'ivory',      name: 'Ivory granite',  a: [214, 205, 188], b: [184, 174, 157], fleck: [112, 104, 96],  flecks: 0.55, pits: 0.9, strata: 0.0 },
    { id: 'sage',       name: 'Sage greenstone', a: [152, 156, 138], b: [122, 128, 112], fleck: [196, 200, 180], flecks: 0.22, pits: 0.25, strata: 0.25 },
    { id: 'slate',      name: 'Slate',          a: [112, 116, 118], b: [84, 89, 93],    fleck: [150, 156, 160], flecks: 0.12, pits: 0.1, strata: 0.6 },
    { id: 'terracotta', name: 'Terracotta sandstone', a: [182, 136, 114], b: [156, 112, 92], fleck: [214, 170, 144], flecks: 0.30, pits: 0.5, strata: 0.45 },
    { id: 'lavender',   name: 'Lavender schist', a: [162, 156, 164], b: [134, 128, 138], fleck: [208, 200, 212], flecks: 0.34, pits: 0.75, strata: 0.35 }
  ];

  // Keep the part of a convex polygon where n.p <= c.
  function clip(poly, nx, ny, c) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const dp = nx * p.x + ny * p.y - c, dq = nx * q.x + ny * q.y - c;
      if (dp <= 0) out.push(p);
      if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
        const t = dp / (dp - dq);
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
    return out;
  }

  // Corner cutting: rounds corners, keeps faces flat, and always stays convex.
  function soften(poly, maxCut) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const L = Math.hypot(q.x - p.x, q.y - p.y) || 1, t = Math.min(0.25, maxCut / L);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      out.push({ x: q.x + (p.x - q.x) * t, y: q.y + (p.y - q.y) * t });
    }
    return out;
  }

  // River-worn: shrink the stone by r, then roll a disc of radius r around it. Every corner ends
  // up at least that round, while faces keep their exact line. The result is always convex.
  function tumble(poly, r) {
    let core = poly;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], l = Math.hypot(q.x - p.x, q.y - p.y);
      if (l < 1e-6) continue; const nx = (q.y - p.y) / l, ny = -(q.x - p.x) / l;
      core = clip(core, nx, ny, nx * p.x + ny * p.y - r);
    }
    core = hull(core); const out = [], n = core.length;
    if (n < 3 || centre(core).area < 40) return tumble(poly, r * 0.8);   // too thin for this disc: use a smaller one
    const dir = (p, q) => Math.atan2(-(q.x - p.x), q.y - p.y);
    for (let i = 0; i < n; i++) {
      const p = core[i], a = dir(core[(i + n - 1) % n], p); let d = dir(p, core[(i + 1) % n]) - a; while (d < 0) d += Math.PI * 2;
      const k = Math.max(1, Math.ceil(d / 0.24)); for (let j = 0; j <= k; j++) out.push({ x: p.x + Math.cos(a + d * j / k) * r, y: p.y + Math.sin(a + d * j / k) * r });
    }
    return hull(out);
  }

  function hull(pts) {
    const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const half = list => {
      const h = [];
      for (const q of list) {
        while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], q) <= 1e-6) h.pop();
        h.push(q);
      }
      h.pop();
      return h;
    };
    return half(p).concat(half(p.reverse()));
  }

  // Drop vertices that crowd the last one kept. Never merges, so curves stay curves.
  function thin(poly, minEdge) {
    let per = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; per += Math.hypot(q.x - p.x, q.y - p.y); });
    const gap = Math.min(minEdge, per / 52), out = [poly[0]];
    for (const p of poly) { const l = out[out.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) >= gap) out.push(p); }
    if (Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < gap) out.pop();
    return hull(out);
  }

  function centre(poly) {
    let A = 0, x = 0, y = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], c = p.x * q.y - q.x * p.y;
      A += c; x += (p.x + q.x) * c; y += (p.y + q.y) * c;
    }
    return { x: x / (3 * A), y: y / (3 * A), area: Math.abs(A / 2) };
  }

  const CROWN = 0.06;                        // how much of the worn cap survives as a gentle curve

  function makeStone(seed, kindIndex, mineralIndex) {
    const r = rng(seed);
    const kind = KINDS[kindIndex == null ? Math.floor(r() * KINDS.length) : kindIndex];
    const mineral = MINERALS[mineralIndex == null ? Math.floor(r() * MINERALS.length) : mineralIndex];
    const w = kind.w[0] + r() * (kind.w[1] - kind.w[0]);
    const h = kind.h[0] + r() * (kind.h[1] - kind.h[0]);
    // An uneven oval…
    const f1 = r() * 6.283, f2 = r() * 6.283, a1 = 0.05 + r() * 0.05, a2 = 0.03 + r() * 0.03;
    const round = rng(seed * 13 + 5)() < kind.round;
    const skew = (r() - 0.5) * (round ? 0.16 : 0.34), pw = (round ? 0.93 : 0.82) + r() * 0.1;
    let poly = [];
    for (let i = 0; i < 72; i++) {
      const t = i / 72 * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const k = 1 + a1 * Math.cos(2 * t + f1) + a2 * Math.cos(3 * t + f2);
      const x = Math.sign(c) * Math.pow(Math.abs(c), pw) * w / 2 * k;
      const y = Math.sign(s) * Math.pow(Math.abs(s), pw) * h / 2 * k;
      poly.push({ x: x + skew * y, y });
    }
    poly = hull(poly);
    const tilt = kind.tilt || 0.035;
    if (round) {
      // …fuller at one end, like an egg or a teardrop…
      const taper = (r() < 0.5 ? -1 : 1) * (0.08 + r() * 0.24), long = w > h;
      poly = hull(poly.map(p => long ? { x: p.x, y: p.y * (1 + taper * p.x / (w / 2)) } : { x: p.x * (1 + taper * p.y / (h / 2)), y: p.y }));
      // …and worn low on two sides. The wear leaves a shallow crown, not a cut: nearly flat, never straight.
      for (const side of [1, -1]) {
        const a = (r() - 0.5) * 2 * tilt, nx = Math.sin(a), ny = side * Math.cos(a);
        const top = Math.max(...poly.map(p => p.x * nx + p.y * ny)), c = top * (0.74 + r() * 0.08);
        poly = hull(poly.map(p => { const d = p.x * nx + p.y * ny; if (d <= c) return p; const k = (d - c) * (1 - CROWN); return { x: p.x - nx * k, y: p.y - ny * k }; }));
      }
    } else {
      // …broken more recently: a few plain faces, corners rubbed down.
      const face = (angle, half) => { poly = clip(poly, Math.cos(angle), Math.sin(angle), half); };
      face(Math.PI / 2 + (r() - 0.5) * 2 * tilt, h / 2 * (kind.flat + r() * 0.06));
      face(-Math.PI / 2 + (r() - 0.5) * 2 * tilt, h / 2 * (kind.flat + r() * 0.06));
      const a = (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 1.5;
      face(a, Math.hypot(Math.cos(a) * w / 2, Math.sin(a) * h / 2) * (0.86 + r() * 0.08));
    }
    poly = thin(tumble(hull(poly), Math.min(w, h) * (round ? 0.24 : 0.3)), 5);
    const c = centre(poly);
    poly = poly.map(p => ({ x: p.x - c.x, y: p.y - c.y }));
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const p of poly) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    return { seed, round, kind, mineral, poly, area: c.area, minX, maxX, minY, maxY,
      radius: Math.max(...poly.map(p => Math.hypot(p.x, p.y))),
      name: mineral.name + ', ' + kind.name };
  }

  /* ---------- surface ---------- */

  function noise2(seed) {
    const r = rng(seed), P = new Uint8Array(512), V = new Float32Array(256);
    const idx = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    for (let i = 0; i < 512; i++) P[i] = idx[i & 255];
    for (let i = 0; i < 256; i++) V[i] = r() * 2 - 1;
    const n = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), X = xi & 255, Y = yi & 255;
      const a = V[P[P[X] + Y]], b = V[P[P[X + 1] + Y]], c = V[P[P[X] + Y + 1]], d = V[P[P[X + 1] + Y + 1]];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    n.fbm = (x, y, o) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; a *= 0.5; } return s; };
    return n;
  }

  // Precompute albedo, normals and alpha once; relight cheaply whenever a stone turns.
  function buildSurface(stone, res, opt) {
    opt = opt || {};
    const pad = 3, poly = stone.poly, n = poly.length;
    const W = Math.ceil((stone.maxX - stone.minX + pad * 2) * res), H = Math.ceil((stone.maxY - stone.minY + pad * 2) * res);
    const ox = stone.minX - pad, oy = stone.minY - pad;
    const E = poly.map((p, i) => { const q = poly[(i + 1) % n], L = Math.hypot(q.x - p.x, q.y - p.y); return [(q.y - p.y) / L, -(q.x - p.x) / L, p.x, p.y]; });
    const EL = poly.map((p, i) => { const q = poly[(i + 1) % n]; return Math.hypot(q.x - p.x, q.y - p.y); });
    const ns = noise2(stone.seed * 31 + 7), m = stone.mineral, r = rng(stone.seed + 99);
    const dome = opt.dome || Math.min(stone.maxX - stone.minX, stone.maxY - stone.minY) * 0.44;
    // A smooth swell over the whole stone: a soft maximum of how far each edge has been approached.
    const K = opt.k || (stone.round ? 9 : 13), G = E.map(e => 1 / (e[0] * e[2] + e[1] * e[3]));
    const swell = (x, y) => { let q = 0; for (let i = 0; i < n; i++) { const g = (x * E[i][0] + y * E[i][1]) * G[i]; if (g > 0.2) q += Math.pow(g, K) * EL[i]; } return q; };
    const rim = poly.map((p, i) => { const q = poly[(i + 1) % n]; return swell((p.x + q.x) / 2, (p.y + q.y) / 2); }).sort((a, b) => a - b)[Math.floor(n * 0.8)];
    const hgt = new Float32Array(W * H), alpha = new Uint8Array(W * H);
    const sa = (r() - 0.5) * 0.7, sc = Math.cos(sa), ss = Math.sin(sa);
    const veinOn = r() < 0.4, veinA = r() * 3.14, vc = Math.cos(veinA), vs = Math.sin(veinA), veinD = (r() - 0.5) * dome * 0.7;
    const alb = new Float32Array(W * H * 3);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const wx = ox + (x + 0.5) / res, wy = oy + (y + 0.5) / res;
      let mn = 1e9;
      for (const e of E) { const d = -((wx - e[2]) * e[0] + (wy - e[3]) * e[1]); if (d < mn) mn = d; }
      const a = mn * res + 0.5;
      alpha[i] = a <= 0 ? 0 : a >= 1 ? 255 : a * 255;
      if (a <= -2) continue;
      const rho = Math.pow(swell(wx, wy) / rim, 1 / K), u = 1 - Math.pow(rho, 2.3);
      const round3d = u > 0.05 ? Math.sqrt(u) : 0.2236 + (u - 0.05) * 2.236;   // keeps falling past the rim, so edges never go flat
      const big = ns.fbm(wx / 34, wy / 34, 3), mid = ns.fbm(wx / 11 + 40, wy / 11, 3), fine = ns(wx * 0.62, wy * 0.62), grit = ns(wx * 1.45 + 7, wy * 1.45);
      const st = wx * ss + wy * sc + big * 9, band = m.strata * (0.5 + 0.5 * ns(st * 0.16, 3.7)) + m.strata * 0.35 * ns(st * 0.55, 9.1);
      const pit = Math.max(0, ns(wx * 0.24 + 31, wy * 0.27 + 5) * 0.6 + ns(wx * 0.5, wy * 0.5 + 77) * 0.5 - (0.80 - m.pits * 0.22)) * 5;
      const px = stone.round ? 0.5 : 1;
      hgt[i] = dome * round3d + big * 2.4 * px + mid * 0.9 * px + fine * 0.16 + grit * 0.13 + band * 0.5 - Math.min(1.6, pit);
      let k = 0.5 + big * 0.75 + mid * 0.4 + (band - m.strata * 0.4) * 0.7; k = k < 0 ? 0 : k > 1 ? 1 : k;
      let R = m.b[0] + (m.a[0] - m.b[0]) * k, G = m.b[1] + (m.a[1] - m.b[1]) * k, B = m.b[2] + (m.a[2] - m.b[2]) * k;
      const f = Math.max(0, ns(wx * 0.85 + 90, wy * 0.85 + 13) - (0.72 - m.flecks * 0.35)) * 2.4 * (0.6 + m.flecks);
      let g = Math.min(0.7, f);
      if (veinOn) { const v = Math.abs(wx * vc + wy * vs - veinD + big * 16 + mid * 4), vw = 1.5 + mid * 1.6; if (v < vw + 1.2) { const q = Math.min(1, vw + 1.2 - v) * 0.42; R += (226 - R) * q; G += (220 - G) * q; B += (208 - B) * q; } }
      R += (m.fleck[0] - R) * g; G += (m.fleck[1] - G) * g; B += (m.fleck[2] - B) * g;
      const v = (1 + grit * 0.055 + fine * 0.05) * (1 - Math.min(0.42, pit * 0.3));
      alb[i * 3] = R * v; alb[i * 3 + 1] = G * v; alb[i * 3 + 2] = B * v;
    }
    const nx = new Float32Array(W * H), ny = new Float32Array(W * H), nz = new Float32Array(W * H);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      if (!alpha[i]) continue;
      const l = x && alpha[i - 1] ? hgt[i - 1] : hgt[i] - 1.1 / res, q = x < W - 1 && alpha[i + 1] ? hgt[i + 1] : hgt[i] - 1.1 / res;
      const u = y && alpha[i - W] ? hgt[i - W] : hgt[i] - 1.1 / res, b = y < H - 1 && alpha[i + W] ? hgt[i + W] : hgt[i] - 1.1 / res;
      const gx = (l - q) * res / 2, gy = (u - b) * res / 2, L = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      nx[i] = gx * L; ny[i] = gy * L; nz[i] = L;
    }
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d'), img = ctx.createImageData(W, H);
    const sh = document.createElement('canvas'); sh.width = Math.ceil(W / res + 40); sh.height = Math.ceil(H / res + 40);
    const surf = { canvas, ctx, img, W, H, res, ox, oy, alb, nx, ny, nz, alpha, angle: null, shadow: sh, shadowPad: 20 };
    relight(surf, 0);
    const sx = sh.getContext('2d');
    // Soft silhouette for contact shadows (blurred by stacking offsets, so no filter support is needed).
    const small = document.createElement('canvas'), q = 7; small.width = Math.ceil(sh.width / q); small.height = Math.ceil(sh.height / q);
    const sm = small.getContext('2d'); sm.imageSmoothingQuality = 'high'; sm.scale(1 / q, 1 / q);
    sm.beginPath(); poly.forEach((p, i) => sm[i ? 'lineTo' : 'moveTo'](p.x - ox + 20, p.y - oy + 20)); sm.fillStyle = '#1f2326'; sm.fill();
    sx.imageSmoothingQuality = 'high';
    sx.globalAlpha = 0.2; for (const [dx, dy] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) sx.drawImage(small, dx, dy, small.width * q, small.height * q);
    return surf;
  }

  // Light comes from the upper left, softened by mist; warm key, cool sky fill.
  const KEY = (() => { const v = [-0.50, -0.68, 0.54], l = Math.hypot(...v); return v.map(a => a / l); })();
  function relight(s, angle) {
    const c = Math.cos(angle), n = Math.sin(angle), D = s.img.data, { nx, ny, nz, alb, alpha } = s;
    const kx = KEY[0] * c + KEY[1] * n, ky = -KEY[0] * n + KEY[1] * c, kz = KEY[2];
    for (let i = 0, j = 0; i < alpha.length; i++, j += 4) {
      const a = alpha[i]; D[j + 3] = a; if (!a) continue;
      const X = nx[i], Y = ny[i], Z = nz[i];
      let k = X * kx + Y * ky + Z * kz; k = k * 0.82 + 0.18; if (k < 0) k = 0;       // wrapped diffuse
      const up = -(X * n + Y * c);                                                 // world-space up
      const sky = 0.36 + 0.17 * up, bounce = up < 0 ? -up * 0.07 : 0, rim = (1 - Z) * (1 - Z) * (up > 0 ? up : 0) * 0.12;
      const p = i * 3;
      D[j] = alb[p] * (k * 0.86 + sky * 0.92 + bounce) + rim * 255;
      D[j + 1] = alb[p + 1] * (k * 0.83 + sky * 0.97 + bounce) + rim * 252;
      D[j + 2] = alb[p + 2] * (k * 0.77 + sky * 1.06 + bounce * 0.95) + rim * 244;
    }
    s.ctx.putImageData(s.img, 0, 0); s.angle = angle;
  }

  Object.assign(Still, { rng, noise2, hull, clip, soften, tumble, KINDS, MINERALS, makeStone, buildSurface, relight, centreOf: centre });
})(typeof globalThis !== 'undefined' ? globalThis : window);
