/* The lake. Painted once per size in layers, then only moved: sky, ridges, mist, water, sand. */
(function (root) {
  const Still = root.Still = root.Still || {};
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  const rgb = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a == null ? 1 : a})`;
  const mix = (a, b, t) => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t));
  const MIST = [231, 226, 215], LAV = [203, 199, 208];

  function grainTile() {
    const c = cv(220, 220), x = c.getContext('2d'), d = x.createImageData(220, 220), r = Still.rng(4);
    for (let i = 0; i < d.data.length; i += 4) { const v = r() < 0.5 ? 60 : 255; d.data[i] = d.data[i + 1] = v; d.data[i + 2] = v * 0.96; d.data[i + 3] = r() * 13; }
    x.putImageData(d, 0, 0); return c;
  }

  // One conifer: a leaning trunk line with uneven, drooping tiers.
  function pine(x, px, base, h, r, col) {
    x.fillStyle = col; x.beginPath(); x.moveTo(px, base - h);
    const n = 7 + Math.floor(h / 9), w = h * (0.17 + r() * 0.06), side = s => {
      const pts = [];
      for (let i = 1; i <= n; i++) { const t = i / n, ww = w * Math.pow(t, 0.85) * (0.65 + r() * 0.55); pts.push([px + s * ww, base - h * (1 - t * 0.93) + h * 0.018], [px + s * ww * 0.36, base - h * (1 - t * 0.93)]); }
      return pts;
    };
    for (const p of side(1)) x.lineTo(p[0], p[1]);
    x.lineTo(px + 1.2, base + 3); x.lineTo(px - 1.2, base + 3);
    for (const p of side(-1).reverse()) x.lineTo(p[0], p[1]);
    x.fill();
  }

  class Scene {
    constructor() { this.grain = grainTile(); }

    resize(w, h, dpr, waterY, sandH) {
      const q = Math.min(dpr, 1.6), rise = Math.round(h * 0.75);
      Object.assign(this, { w, h, q, rise, waterY, sandH });
      this.horizon = Math.round(waterY - Math.max(70, h * 0.16));
      const H = h + rise, hz = this.horizon + rise, c = cv(w * q, H * q), x = c.getContext('2d');
      const ns = Still.noise2(21), u = Math.max(0.62, Math.min(1.25, h / 900));
      x.scale(q, q);

      // Sky: cloud painted at low resolution, so it stays soft and never bands like a gradient.
      const sw = 240, sh = Math.round(sw * hz / w), s = cv(sw, sh), sx = s.getContext('2d'), sd = sx.createImageData(sw, sh);
      for (let j = 0, i = 0; j < sh; j++) for (let k = 0; k < sw; k++, i += 4) {
        const t = j / sh, X = k / sw * w / 620, Y = j / sh * hz / 200;
        const cl = ns.fbm(X + 3, Y * 1.7, 4), veil = ns.fbm(X * 0.6 + 40, Y * 0.8 + 9, 3);
        let p = mix([194, 194, 204], [234, 228, 216], Math.min(1, Math.max(0, t * 1.08 + cl * 0.5)));
        const warm = Math.max(0, t - 0.6) * 1.1 * (0.6 + veil); p = [p[0] + warm * 12, p[1] + warm * 2, p[2] - warm * 12];
        const n = (((k * 73 + j * 151) % 17) / 17 - 0.5) * 1.6;
        sd.data[i] = p[0] + cl * 9 + n; sd.data[i + 1] = p[1] + cl * 8 + n; sd.data[i + 2] = p[2] + cl * 6 + n; sd.data[i + 3] = 255;
      }
      sx.putImageData(sd, 0, 0); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, w, hz + 2);

      // A low sun, almost lost.
      const R = Math.max(26, 44 * u), sunX = w * 0.735, sunY = hz - h * 0.30;
      x.fillStyle = 'rgba(250,238,222,.16)'; for (const k of [2.1, 1.55, 1.22]) { x.beginPath(); x.arc(sunX, sunY, R * k, 0, 7); x.fill(); }
      x.fillStyle = 'rgba(250,240,226,.86)'; x.beginPath(); x.arc(sunX, sunY, R, 0, 7); x.fill();

      // Ridges, each paler and closer to the sky than the last.
      const ridge = (seed, base, amp, freq, col, foot, trees) => {
        const y = X => hz - base * u - (ns.fbm(X * freq / u + seed * 9.7, seed * 3.1, 5) + 0.32) * amp * u;
        const top = hz - base * u - amp * 0.9 * u, g = x.createLinearGradient(0, top, 0, hz);
        g.addColorStop(0, rgb(col)); g.addColorStop(0.5, rgb(mix(col, MIST, foot * 0.55))); g.addColorStop(1, rgb(mix(col, MIST, foot)));
        x.fillStyle = g; x.beginPath(); x.moveTo(-5, hz + 1);
        const r = Still.rng(seed * 77);
        if (!trees) for (let X = -5; X <= w + 5; X += 2) x.lineTo(X, y(X));
        else for (let X = -5; X <= w + 5;) { const s2 = (2 + r() * 3) * u, th = trees * u * (0.35 + r() * 0.8) * (0.55 + 0.9 * Math.max(0, ns(X / (60 * u), seed) + 0.5)); x.lineTo(X, y(X)); x.lineTo(X + s2 * 0.5, y(X) - th); x.lineTo(X + s2, y(X)); X += s2; }
        x.lineTo(w + 5, hz + 1); x.fill();
      };
      const veil = (y, hh, a) => { const g = x.createLinearGradient(0, y - hh, 0, y); g.addColorStop(0, rgb(MIST, 0)); g.addColorStop(1, rgb(MIST, a)); x.fillStyle = g; x.fillRect(0, y - hh, w, hh); };
      ridge(1, 92, 210, 0.0022, [198, 195, 205], 0.8);
      ridge(2, 58, 170, 0.0031, [178, 180, 188], 0.85);
      veil(hz, 120 * u, 0.4);
      ridge(3, 26, 120, 0.0042, [152, 163, 158], 0.8, 7);
      veil(hz, 60 * u, 0.45);
      ridge(5, 2, 56, 0.0060, [122, 136, 125], 0.62, 13);
      // Near spit with standing pines, on the left.
      const spit = Math.min(w * 0.36, 460), r = Still.rng(12), sy = X => hz + 3 - Math.max(0, 1 - X / spit) * 26 * u - ns(X / 40, 5) * 3;
      x.fillStyle = rgb([88, 102, 91]); x.beginPath(); x.moveTo(-5, hz + 5); for (let X = -5; X <= spit; X += 4) x.lineTo(X, sy(X)); x.lineTo(spit + 30, hz + 4); x.fill();
      for (let i = 0; i < 26; i++) { const X = Math.pow(r(), 1.5) * spit * 0.88, d = r(); pine(x, X, sy(X) + 3, (36 + r() * 62) * u * (1.1 - X / spit * 0.65), r, rgb(mix([78, 92, 82], [138, 148, 138], d * 0.75))); }
      veil(hz + 4, 34 * u, 0.42);

      // Water: the far shore, folded over and dissolved.
      const wh = H - hz, m = cv(w / 5, wh / 14), mx = m.getContext('2d'); mx.imageSmoothingQuality = 'high';
      mx.translate(0, m.height); mx.scale(1, -1); mx.drawImage(c, 0, (hz - wh * 0.8) * q, w * q, wh * 0.8 * q, 0, 0, m.width, m.height);
      x.drawImage(m, 0, hz, w, wh);
      let g = x.createLinearGradient(0, hz, 0, H); g.addColorStop(0, 'rgba(226,222,212,.30)'); g.addColorStop(0.35, 'rgba(176,184,180,.45)'); g.addColorStop(1, 'rgba(142,155,150,.72)');
      x.fillStyle = g; x.fillRect(0, hz, w, wh);
      const lr = Still.rng(33);
      for (let i = 0; i < 420; i++) {
        const t = Math.pow(lr(), 1.7), y = hz + 1 + t * wh, L = (14 + lr() * 90) * (0.5 + t * 2.2), X = lr() * (w + 200) - 100;
        x.fillStyle = lr() < 0.55 ? `rgba(246,241,230,${0.05 + lr() * 0.13})` : `rgba(92,106,102,${0.03 + lr() * 0.07})`;
        x.beginPath(); x.ellipse(X, y, L, 0.4 + t * 1.5, 0, 0, 7); x.fill();
      }
      x.fillStyle = 'rgba(244,239,228,.55)'; x.fillRect(0, hz, w, 1);
      x.fillStyle = x.createPattern(this.grain, 'repeat'); x.fillRect(0, 0, w, H);
      this.back = c;

      // Drifting mist: soft sprites from noise.
      const fw = 260, fh = 60, f = cv(fw, fh), fx = f.getContext('2d'), fd = fx.createImageData(fw, fh);
      for (let j = 0, i = 0; j < fh; j++) for (let k = 0; k < fw; k++, i += 4) {
        const e = Math.sin(Math.PI * k / fw) * Math.pow(Math.sin(Math.PI * j / fh), 1.4), a = Math.max(0, ns.fbm(k / 46, j / 12 + 60, 4) + 0.42) * e;
        fd.data[i] = 240; fd.data[i + 1] = 236; fd.data[i + 2] = 227; fd.data[i + 3] = Math.min(255, a * 285);
      }
      fx.putImageData(fd, 0, 0); this.fog = f;
      this.paintSand(w, sandH, q);
    }

    paintSand(w, sh, q) {
      const lip = 26, c = cv(w * q, (sh + lip) * q), x = c.getContext('2d'), ns = Still.noise2(8), H = sh + lip; x.scale(q, q);
      const edge = X => 15 + ns(X / 260, 1.5) * 11 + ns(X / 70, 7) * 2.5;
      const shape = d => { x.beginPath(); x.moveTo(0, H); for (let X = 0; X <= w + 6; X += 6) x.lineTo(X, edge(X) + d); x.lineTo(w, H); x.closePath(); };
      shape(-5); x.fillStyle = 'rgba(120,120,108,.20)'; x.fill();
      shape(-1); x.fillStyle = 'rgb(187,178,160)'; x.fill();        // wet sand
      shape(6); x.fillStyle = 'rgb(222,213,196)'; x.fill();
      x.save(); shape(6); x.clip();
      // Raked lines, following the shore.
      for (let i = 0; i < 16; i++) for (const [d, col] of [[0, 'rgba(150,138,118,.28)'], [1.5, 'rgba(250,245,234,.62)']]) {
        x.strokeStyle = col; x.lineWidth = 1.1; x.beginPath();
        for (let X = 0; X <= w + 8; X += 8) x.lineTo(X, edge(X) + 15 + i * 9 + d + ns(X / 180, i * 0.11) * 4);
        x.stroke();
      }
      const r = Still.rng(3); for (let i = 0; i < w * sh / 90; i++) { x.fillStyle = r() < 0.5 ? 'rgba(120,106,88,.22)' : 'rgba(255,252,244,.4)'; x.fillRect(r() * w, r() * H, 1, 1); }
      x.restore();
      this.sand = c; this.lip = lip;
    }

    drawBack(x, pan, time) {
      const o = Math.min(this.rise, pan * 0.32);
      x.drawImage(this.back, 0, -this.rise + o, this.w, this.h + this.rise);
      const hz = this.horizon + o, w = this.w;
      for (const [sp, y, ww, hh, a, p] of [[5, -30, 1.3, 120, 0.75, 0], [-3.4, -74, 1.6, 150, 0.55, 0.4], [8, 6, 1.0, 64, 0.6, 0.75]]) {
        const W = Math.max(700, w * ww), span = w + W, X = ((time * sp + p * span) % span + span) % span - W;
        x.globalAlpha = a; x.drawImage(this.fog, X, hz + y - hh / 2, W, hh); x.drawImage(this.fog, X + span > w ? X - span : X + span, hz + y - hh / 2, W, hh);
      }
      x.globalAlpha = 1;
    }

    drawSand(x) { x.drawImage(this.sand, 0, this.h - this.sandH - this.lip, this.w, this.sandH + this.lip); }
  }
  Still.Scene = Scene;
})(window);
