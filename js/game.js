/* Still: hands, camera, modes and drawing. */
(function () {
  const { World, Scene, Sound, makeStone, buildSurface, relight, PLINTH, WATER_Y, CM, rng } = Still;
  const { Body } = Matter;
  const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const view = $('view'), X = view.getContext('2d'), layer = document.createElement('canvas'), L = layer.getContext('2d');
  const calmQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const store = { get(k, d) { try { const v = localStorage.getItem('still.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('still.' + k, JSON.stringify(v)); } catch (e) { } } };

  const SET = 12;                                              // stones in a Height attempt
  const WEIGHTS = { zen: [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 5], height: [0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 5] };   // Height deals more awkward stones
  const OPENING = [[920,0,2,-10.11,-25.29,0.0298],[921,1,0,-16.47,-87.21,0.0665],[922,5,3,-25.32,-175.64,-0.0276],[923,1,1,-37.12,-268.59,-0.0711],[924,3,4,-36.48,-328.16,-0.1014],[925,3,0,-59.33,-365.61,-0.3774]];

  const world = new World(), scene = new Scene(), sound = new Sound(), surfaces = new WeakMap();
  sound.on = store.get('sound', true);
  let W = 0, H = 0, dpr = 1, S0 = 1, sandH = 128, waterY = 0, time = 0, last = 0;
  const cam = { s: 1, pan: 0, ts: 1, tp: 0 };
  let mode = 'intro', held = null, hand = null, ripples = [], best = store.get('best', 0), standing = 0, bestFlash = 0;
  let dirty = true;
  const rooms = {};                                            // each mode keeps its own sculpture

  /* ---------- stones ---------- */
  const surface = st => { let s = surfaces.get(st); if (!s) { s = buildSurface(st, clamp(dpr * S0 * 1.05, 1, st === base ? 1.5 : 2), st === base ? BASE_LOOK : null); surfaces.set(st, s); } return s; };
  const base = (() => { const c = Still.centreOf(PLINTH), poly = PLINTH.map(p => ({ x: p.x - c.x, y: p.y - c.y })), xs = poly.map(p => p.x), ys = poly.map(p => p.y);
    return { seed: 71, poly, c, mineral: { a: [128, 134, 128], b: [94, 101, 99], fleck: [172, 174, 160], flecks: 0.3, pits: 0.2, strata: 0.3 }, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }; })(), BASE_LOOK = { dome: 150, k: 12 };

  let seedAt = (Date.now() % 1e6) | 0;
  function deal(room) {
    const recent = room.tray.concat(room.lastDealt || []).slice(-4); let k, m, t = 0;
    do { k = WEIGHTS[room.name][Math.floor(Math.random() * WEIGHTS[room.name].length)]; m = Math.floor(Math.random() * 5); t++; }
    while (t < 12 && (recent.filter(s => s.kindIndex === k).length > 1 || recent.some(s => s.mineralIndex === m && Math.random() < 0.7) || (k > 3 && room.tray.some(s => s.kindIndex === k))));
    const s = makeStone(++seedAt, k, m); s.kindIndex = k; s.mineralIndex = m; room.lastDealt = [s]; return s;
  }
  const slots = () => (W < 480 ? 4 : 5);
  const room = () => rooms[mode];
  function newRoom(name) {
    const r = { name, tray: [], left: name === 'height' ? SET : Infinity, history: [], stones: [], moving: false, ended: false };
    fill(r); return r;
  }
  function fill(r) { while (r.tray.length < slots() && r.left > 0) { r.tray.push(deal(r)); r.left--; } }

  /* ---------- tray ---------- */
  function drawTray() {
    const r = room(), tray = $('tray'); if (!r) return;
    const k = Math.min(W < 700 ? 0.42 : 0.66, (W - 36 - r.tray.length * 16) / Math.max(1, r.tray.reduce((a, s) => a + s.maxX - s.minX, 0)), (sandH - 38) / 140), have = new Map([...tray.children].map(b => [b.stone, b]));
    for (const [st, b] of have) if (!r.tray.includes(st) || b.k !== k) { b.remove(); have.delete(st); }
    r.tray.forEach((st, i) => {
      let b = have.get(st);
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; b.stone = st; b.k = k; b.setAttribute('aria-label', st.name); b.title = st.name;
        const w = (st.maxX - st.minX) * k, h = (st.maxY - st.minY) * k, c = document.createElement('canvas'), q = Math.max(dpr, 1.5), x = c.getContext('2d'), s = surface(st);
        c.width = (w + 24) * q; c.height = (h + 22) * q; c.style.width = w + 24 + 'px'; c.style.height = h + 22 + 'px'; x.scale(q, q); x.imageSmoothingQuality = 'high';
        x.globalAlpha = 0.62; x.drawImage(s.shadow, 12 - 20 * k + 6, 10 + h * 0.62, s.shadow.width * k, s.shadow.height * k * 0.42); x.globalAlpha = 1;
        if (s.angle !== 0) relight(s, 0);
        x.drawImage(s.canvas, 12 - 3 * k, 8 - 3 * k, s.W / s.res * k, s.H / s.res * k); b.append(c);
        b.addEventListener('pointerdown', e => grabFromTray(e, st)); b.addEventListener('click', e => { if (e.detail === 0) hover(st, true); });
      }
      if (tray.children[i] !== b) tray.insertBefore(b, tray.children[i] || null);
    });
    const n = r.tray.length + (r.left === Infinity ? 0 : r.left);
    $('count').textContent = r.name === 'height' && n && !r.ended ? (n === 1 ? 'One stone left' : n + ' stones left') : '';
    $('undo').disabled = !r.history.length && !held; $('restart').disabled = !world.stones.length && !r.history.length; $('snap').disabled = !world.stones.length;
  }

  /* ---------- holding ---------- */
  const toWorld = (x, y) => ({ x: (x - W / 2) / cam.s, y: (y - waterY - cam.pan) / cam.s + WATER_Y });
  const toScreenY = y => waterY + (y - WATER_Y) * cam.s + cam.pan;

  function remember() {
    const r = room();
    r.history.push({ stones: world.snapshot(), moving: !world.still, tray: r.tray.slice(), left: r.left }); if (r.history.length > 80) r.history.shift();
  }
  function hold(st, x, y, angle, inTray) {
    const b = world.makeBody(st, x, y, angle || 0);
    held = { b, st, want: { x, y }, angle: angle || 0, spin: 0, turned: 0, drop: 0, inTray: !!inTray };
    if (!inTray) world.settleHeld(b, x, y);
    document.body.classList.add('holding'); $('turn').hidden = false; $('end').hidden = true; $('undo').disabled = false; bestFlash = 0; dirty = true; tutor('lift');
  }
  function take(st) { const r = room(); remember(); r.tray.splice(r.tray.indexOf(st), 1); fill(r); }
  function reachHand() {
    const { b, want } = held; held.inTray = false; Body.setAngle(b, held.angle); world.settleHeld(b, b.position.x, b.position.y);
    // A quick flick lets go before the stone has caught up: bring it to the hand first, sliding round anything solid.
    if (Math.hypot(want.x - b.position.x, want.y - b.position.y) > 230) world.settleHeld(b, want.x, want.y);
    for (let i = 0; i < 40; i++) { const dx = want.x - b.position.x, dy = want.y - b.position.y, d = Math.hypot(dx, dy); if (d < 0.5) break; const m = Math.min(1, 9 / d); world.settleHeld(b, b.position.x + dx * m, b.position.y + dy * m); }
  }
  function letGo() {
    if (!held) return;
    reachHand(); const { b, st } = held;
    world.add(st, b.position.x, b.position.y, b.angle); endHold(); tutor('drop'); room().ended = false;
  }
  // Opened in mid-air, the hand leaves the stone waiting inside its turning ring. Close to a surface, it drops.
  const WAIT = 60;
  function release() {
    reachHand(); const { b } = held; held.drop = world.dropDistance(b);
    if (held.drop <= WAIT) { letGo(); return; }
    held.want = { x: b.position.x, y: b.position.y }; dirty = true;
    $('live').textContent = held.st.name + ' is waiting. Drag the ring to turn it, or choose Let go.';
  }
  const ringSize = () => Math.max(58, held.st.radius * cam.s + 24);
  const fromStone = e => ({ x: e.clientX - W / 2 - held.b.position.x * cam.s, y: e.clientY - toScreenY(held.b.position.y) });
  function onRing(e) {
    if (!held || Matter.Vertices.contains(held.b.vertices, toWorld(e.clientX, e.clientY))) return false;
    const q = fromStone(e); return Math.abs(Math.hypot(q.x, q.y) - ringSize()) < (e.pointerType === 'touch' ? 34 : 24);
  }
  // A stone with another resting on it cannot be picked up by a tap; it would bring the rest down.
  const burdened = b => world.stones.some(o => o !== b && o.position.y < b.position.y && Matter.Bounds.overlaps(o.bounds, b.bounds) && Matter.Collision.collides(o, b));
  function endHold() { held = null; hand = null; keys.clear(); view.style.cursor = ''; document.body.classList.remove('holding'); $('turn').hidden = true; dirty = true; drawTray(); }
  function putBack() { if (held) undo(); }

  function hover(st, focus) {              // choose without dragging: the stone waits above the sculpture
    if (held) putBack();
    take(st); const top = -standing - 40 - st.radius; hold(st, 0, Math.max(top, toWorld(0, 110).y + st.radius * 0.6), 0); hand = null; held.keyboard = !!focus;
    drawTray(); if (focus) $('drop').focus({ preventScroll: true });
    $('live').textContent = st.name + ' in hand. Arrow keys move it, Q and E turn it, Enter lets it go.';
  }
  const lift = e => (e.pointerType === 'touch' ? 84 : 0);

  function grabFromTray(e, st) {
    if (e.button || hand) return; e.preventDefault(); sound.start(); if (held) putBack();
    if (!room().tray.includes(st)) return;
    try { e.target.releasePointerCapture(e.pointerId); } catch (err) { }
    const p = toWorld(e.clientX, e.clientY - lift(e)); take(st); hold(st, p.x, p.y, 0, true);   // inTray: free to pass over the sand; solid once lifted
    hand = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, dy: -lift(e) / cam.s, tray: true, moved: false, e };
  }
  view.addEventListener('pointerdown', e => {
    if (e.button || mode === 'intro') return; e.preventDefault(); if (document.activeElement) document.activeElement.blur();
    if (hand) { if (e.pointerId !== hand.id && !hand.twist) hand.twist = { id: e.pointerId, a: null, x: e.clientX, y: e.clientY }; return; }
    const p = toWorld(e.clientX, e.clientY);
    if (onRing(e)) { const q = fromStone(e); hand = { id: e.pointerId, ring: true, a: Math.atan2(q.y, q.x), e }; view.style.cursor = 'grabbing'; dirty = true; return; }
    if (held) { hand = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: 0, dx: held.b.position.x - p.x, dy: held.b.position.y - p.y, moved: false, e }; return; }
    // Lift a stone that is already placed.
    const reach = e.pointerType === 'touch' ? 14 / cam.s : 0;
    const b = world.stones.slice().reverse().find(b => !b.sunk && (Matter.Vertices.contains(b.vertices, p) || (reach && Math.hypot(b.position.x - p.x, b.position.y - p.y) < reach)));
    if (!b) return;
    remember(); const { x, y } = b.position, a = b.angle, free = !burdened(b); world.remove(b); hold(b.stone, x, y, a);
    hand = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: 0, dx: x - p.x, dy: y - p.y - lift(e) / cam.s * 0.5, moved: false, lifted: true, free, e }; drawTray();
  });
  addEventListener('pointermove', e => {
    if (held && !hand) { const on = onRing(e); if (on !== held.over) { held.over = on; dirty = true; } view.style.cursor = 'grab'; return; }
    if (!hand || !held) return;
    if (hand.ring) {
      if (e.pointerId !== hand.id) return;
      const q = fromStone(e), a = Math.atan2(q.y, q.x), d = a - hand.a; hand.a = a; turnBy(Math.atan2(Math.sin(d), Math.cos(d))); return;
    }
    if (hand.twist && e.pointerId === hand.twist.id) { hand.twist.x = e.clientX; hand.twist.y = e.clientY; }
    else if (e.pointerId === hand.id) { hand.e = e; if (Math.hypot(e.clientX - hand.x0, e.clientY - hand.y0) > 7) hand.moved = true; }
    else return;
    if (hand.moved) { const p = toWorld(hand.e.clientX, hand.e.clientY); held.want = { x: p.x + hand.dx, y: p.y + hand.dy }; if (held.want.y < WATER_Y - 20) held.inTray = false; }
    if (hand.twist) {
      const a = Math.atan2(hand.twist.y - hand.e.clientY, hand.twist.x - hand.e.clientX);
      if (hand.twist.a != null) { let d = a - hand.twist.a; d = Math.atan2(Math.sin(d), Math.cos(d)); turnBy(d); } hand.twist.a = a;
    }
  });
  function pointerEnd(e) {
    if (!hand) return;
    if (hand.twist && e.pointerId === hand.twist.id) { hand.twist = null; return; }
    if (e.pointerId !== hand.id || !held) return;
    const h = hand; hand = null; view.style.cursor = 'grab'; dirty = true;
    if (h.ring) return;
    if (e.type === 'pointercancel') { held.want = { x: held.b.position.x, y: Math.min(held.b.position.y, -standing - 60) }; held.inTray = false; return; }
    if (!h.moved) {
      if (h.tray) { const st = held.st; putBack(); hover(st); }
      else if (h.lifted) { if (h.free) held.want.y -= 34; else putBack(); }     // a tap picks it up to be turned
      return;
    }
    if (h.e.clientY - (h.tray ? lift(h.e) * 0.4 : 0) > H - sandH - 6) putBack(); else release();
  }
  addEventListener('pointerup', pointerEnd); addEventListener('pointercancel', pointerEnd);
  addEventListener('wheel', e => { if (held) { e.preventDefault(); const d = e.deltaMode ? e.deltaY * 16 : e.deltaY; turnBy(clamp(d, -60, 60) * 0.0022); } }, { passive: false });
  view.addEventListener('contextmenu', e => e.preventDefault());

  function turnBy(a) { if (!held) return; held.angle += a; held.turned += Math.abs(a); dirty = true; if (held.turned > 0.25) tutor('turn'); }

  const keys = new Set(), TURN = { q: -1, a: -1, '[': -1, e: 1, d: 1, ']': 1 }, MOVE = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  addEventListener('keydown', e => {
    if (mode === 'intro' || $('photo').open) return; const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); undo(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (held && (TURN[k] || MOVE[k])) { e.preventDefault(); if (!e.repeat && TURN[k]) turnBy(TURN[k] * 0.03); keys.add(k); held.fine = e.shiftKey; return; }
    if (held && (k === 'enter' || k === ' ') && !(document.activeElement && document.activeElement.closest('#turn, #bar'))) { e.preventDefault(); const kb = held.keyboard; letGo(); if (kb) focusTray(); return; }
    if (k === 'escape') putBack(); else if (k === 'u') undo(); else if (k === 'm') toggleSound(); else if (k === 'p' && !held && !$('snap').disabled) photo();
    else if (/^[1-5]$/.test(k) && !hand) { const st = room().tray[k - 1]; if (st) { sound.start(); hover(st, true); } }
  });
  addEventListener('keyup', e => { keys.delete(e.key.toLowerCase()); if (held) held.fine = e.shiftKey; });
  addEventListener('blur', () => keys.clear());
  const focusTray = () => { const b = $('tray').firstElementChild; if (b) b.focus({ preventScroll: true }); };
  for (const [id, k] of [['ccw', 'q'], ['cw', 'e']]) {
    const b = $(id), up = () => keys.delete(k);
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); turnBy(TURN[k] * 0.03); keys.add(k); try { b.setPointerCapture(e.pointerId); } catch (err) { } });
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('click', e => { if (e.detail === 0) turnBy(TURN[k] * 0.09); });
  }
  $('drop').addEventListener('click', e => { const kb = e.detail === 0; letGo(); if (kb) focusTray(); });

  /* ---------- undo, restart, modes ---------- */
  function undo() {
    const r = room(), h = r && r.history.pop(); if (!h) return;
    if (held) { held = null; hand = null; keys.clear(); view.style.cursor = ''; document.body.classList.remove('holding'); $('turn').hidden = true; }
    r.tray = h.tray; r.left = h.left; r.ended = false; $('end').hidden = true; bestFlash = 0;
    world.restore(h.stones, h.moving); if (world.still) standing = world.height(); aim(); drawTray(); dirty = true;
  }
  function restart() {
    const r = room(); if (!r) return; if (held) putBack();
    remember(); world.clear(); r.tray = []; r.left = r.name === 'height' ? SET : Infinity; r.ended = false; fill(r); standing = 0; bestFlash = 0; $('end').hidden = true; aim(); drawTray(); dirty = true;
  }
  function leave() { if (held) putBack(); const r = room(); if (r) { r.stones = world.snapshot(); r.moving = !world.still; } }
  function enter(name) {
    if (name === mode) return; leave(); mode = name; ripples = []; bestFlash = 0; $('end').hidden = true;
    document.body.classList.toggle('intro', name === 'intro');
    if (name === 'intro') {
      world.restore(OPENING.map(([s, k, m, x, y, a], i) => ({ stone: OPENING.made ? OPENING.made[i] : makeStone(s, k, m), x, y, a, id: i + 1 }))); OPENING.made = world.stones.map(b => b.stone);
      $('go-best').textContent = best ? `Twelve stones. Your best is ${cm(best)}` : 'Twelve stones, as tall as they will stand'; $('hint').hidden = true; tut = null;
    } else {
      if (!rooms[name]) rooms[name] = newRoom(name); const r = rooms[name]; fill(r); world.restore(r.stones, r.moving);
      $('mode-zen').setAttribute('aria-pressed', name === 'zen'); $('mode-height').setAttribute('aria-pressed', name === 'height'); $('tray').textContent = ''; drawTray(); finish();
      if (!store.get('taught', false) && !tut) teach(); else if (!tut) { if (name === 'height' && !world.stones.length) whisper('height'); else $('hint').hidden = true; }
    }
    if (world.still) standing = world.height(); aim(); dirty = true;
  }
  const cm = v => Math.round(v / CM) + ' cm';

  world.onHit = (v, a, b) => { const s = a.stone ? a : b, o = a.stone && b.stone ? b : s; if (!s.sunk) sound.knock(v, Math.min(s.area, o.area), s.position.x, Math.min(a.id, b.id) + ':' + Math.max(a.id, b.id)); };
  world.onSplash = (b, f) => { sound.splash(f, b.position.x); for (let i = 0; i < 3; i++) ripples.push({ x: b.position.x, t: -i * 0.42, f: 0.5 + f }); tutor('lost'); };
  world.onStill = () => {
    standing = world.height(); aim(); tutor('settled'); dirty = true;
    if (mode === 'height') {
      if (standing > best + 2.5) { const first = !best; best = standing; store.set('best', best); bestFlash = 1; if (!first) sound.bowl(); $('live').textContent = 'New best, ' + cm(best); } else $('live').textContent = cm(standing) + ' tall';
      finish();
    }
  };
  function finish() {
    const r = room(); if (!r || r.name !== 'height' || held || r.tray.length || r.left || !world.still) return;
    r.ended = true; $('end-text').textContent = standing < 10 ? 'The lake kept them all.' : standing >= best - 1 ? `${cm(standing)}. The tallest you have built.` : `${cm(standing)}. Your best is ${cm(best)}.`; $('end').hidden = false; drawTray();
  }

  /* ---------- tutorial ---------- */
  const touch = matchMedia('(pointer: coarse)').matches; let tut = null, tutTimer = 0;
  const SAY = {
    lift: 'Take a stone from the sand and carry it over the rock.',
    turn: 'Open your hand in mid-air and it will wait. Drag the ring to turn it.',
    drop: 'Lower it until it almost touches, then let go.', settled: 'Let it find its rest.', more: 'Now another, on top. Look for the flat faces.',
    lost: 'The lake takes some. Undo brings them back.', done: 'That is all there is. Take your time.', height: 'Twelve stones. They reach higher on their ends.'
  };
  function say(k) { $('hint').hidden = false; $('hint-text').textContent = SAY[k]; $('skip').hidden = k === 'done' || k === 'height'; }
  function whisper(k) { clearTimeout(tutTimer); say(k); tutTimer = setTimeout(() => { if (!tut) $('hint').hidden = true; }, 5200); }
  function teach() { clearTimeout(tutTimer); tut = { step: 'lift', placed: 0 }; say('lift'); }
  function endTeach() { clearTimeout(tutTimer); tut = null; store.set('taught', true); $('hint').hidden = true; }
  function tutor(ev) {
    if (!tut) return;
    if (ev === 'lift' && tut.step === 'lift') { tut.step = 'turn'; say('turn'); }
    else if (ev === 'turn' && tut.step === 'turn') { tut.step = 'drop'; say('drop'); }
    else if (ev === 'drop' && (tut.step === 'drop' || tut.step === 'turn')) { tut.step = 'settled'; say('settled'); }
    else if (ev === 'lost') { say('lost'); tut.step = tut.placed ? 'more' : 'lift'; }
    else if (ev === 'settled' && tut.step === 'settled') { tut.placed = 1; tut.step = 'more'; say('more'); }
    else if (ev === 'settled' && tut.step === 'more' && world.stones.length > 1 && !held) { store.set('taught', true); tut = null; whisper('done'); }
  }

  /* ---------- camera ---------- */
  function layout() {
    const r = view.getBoundingClientRect(); W = Math.max(280, r.width); H = Math.max(260, r.height); dpr = clamp(devicePixelRatio || 1, 1, 2);
    sandH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sand')) || 128;
    for (const c of [view, layer]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    S0 = clamp(Math.min(W / (W < 700 ? 690 : 900), H / 860), 0.4, 1.3);
    waterY = Math.round(H - sandH - clamp(H * 0.105, 34, 110)); scene.resize(W, H, dpr, waterY, sandH);
    if (rooms.zen) fill(rooms.zen); aim(true); drawTray(); dirty = true;
  }
  const offX = () => (mode === 'intro' && W >= 700 ? W * 0.19 : 0);
  function aim(snap) {
    const top = W < 700 ? 74 : 92, room = waterY - top, need = WATER_Y + standing + (mode === 'intro' ? (W < 700 ? 230 : 40) : 175), min = Math.max(0.3, S0 * 0.58);
    cam.ts = clamp(room / need, min, S0); cam.tp = Math.max(0, need * cam.ts - room);
    if (snap || calmQuery.matches || !last) { cam.s = cam.ts; cam.pan = cam.tp; }
    dirty = true;
  }

  /* ---------- drawing ---------- */
  function place(c, dx) { c.setTransform(cam.s * dpr, 0, 0, cam.s * dpr, (W / 2 + (dx || 0)) * dpr, (waterY + cam.pan - WATER_Y * cam.s) * dpr); }
  let budget = 0;
  function drawStone(c, st, x, y, a, shadow) {
    const s = surface(st);
    if (budget > 0 && (s.angle == null || Math.abs(Math.atan2(Math.sin(a - s.angle), Math.cos(a - s.angle))) > (world.still ? 0.004 : 0.05))) { relight(s, a); budget--; }
    c.save(); c.translate(x, y);
    if (shadow) { c.save(); c.globalCompositeOperation = 'source-atop'; c.globalAlpha = 0.72; c.translate(5, 9); c.rotate(a); c.drawImage(s.shadow, s.ox - s.shadowPad, s.oy - s.shadowPad); c.restore(); }
    c.rotate(a); c.drawImage(s.canvas, s.ox, s.oy, s.W / s.res, s.H / s.res); c.restore();
  }
  function drawBase(c) { const s = surface(base); c.drawImage(s.canvas, base.c.x + s.ox, base.c.y + s.oy, s.W / s.res, s.H / s.res); }

  function draw(clean) {
    const t = calmQuery.matches ? 40 : time, dx = offX(), wy = waterY + cam.pan; budget = clean ? 99 : 4;
    X.setTransform(dpr, 0, 0, dpr, 0, 0); X.imageSmoothingQuality = 'high'; scene.drawBack(X, cam.pan, t);

    // Everything above the water goes on its own layer, so contact shadows and the reflection come from the real scene.
    L.setTransform(1, 0, 0, 1, 0, 0); L.clearRect(0, 0, layer.width, layer.height); L.imageSmoothingQuality = 'high';
    L.save(); L.beginPath(); L.rect(0, 0, layer.width, wy * dpr); L.clip(); place(L, dx); drawBase(L);
    const order = world.stones.slice().sort((a, b) => b.position.y - a.position.y);
    for (const b of order) drawStone(L, b.stone, b.position.x, b.position.y, b.angle, true);
    if (held && !clean) { const p = held.b.position; drawStone(L, held.st, p.x, p.y, held.b.angle, true); }
    L.restore();

    // Below the surface, dim and green.
    if (wy < H) {
      X.save(); X.beginPath(); X.rect(0, wy, W, H - wy); X.clip(); place(X, dx); X.globalAlpha = 0.34; drawBase(X);
      for (const b of order) if (b.bounds.max.y > WATER_Y) { X.globalAlpha = 0.42 * clamp(1 - (b.position.y - WATER_Y) / 190, 0, 1); drawStone(X, b.stone, b.position.x, b.position.y, b.angle, false); }
      X.restore(); X.setTransform(dpr, 0, 0, dpr, 0, 0); X.globalAlpha = 1;
      const deep = X.createLinearGradient(0, wy, 0, wy + 150 * cam.s); deep.addColorStop(0, 'rgba(150,161,156,0)'); deep.addColorStop(1, 'rgba(150,161,156,.8)'); X.fillStyle = deep; X.fillRect(0, wy, W, H - wy);
      // Reflection, broken into strips by the water.
      const depth = Math.min(H - sandH + 18 - wy, 190), step = 3, x0 = Math.max(0, W / 2 + dx - 430 * cam.s), ww = Math.min(W - x0, 860 * cam.s);
      for (let y = 0; y < depth; y += step) {
        const k = y / depth, sy = wy - (y + step) * 1.12; if (sy < 0) break;
        X.globalAlpha = 0.44 * (1 - k * 0.8) * (0.8 + 0.2 * Math.sin(y * 0.9 + t * 1.1));
        X.drawImage(layer, x0 * dpr, sy * dpr, ww * dpr, step * 1.12 * dpr, x0 + Math.sin(y * 0.33 - t * 0.9) * (0.5 + k * 4.5) + Math.sin(y * 1.3 + t * 0.6) * k * 1.6, wy + y, ww, step + 0.4);
      }
      X.globalAlpha = 1;
    }
    X.drawImage(layer, 0, 0, W, H);
    // Waterline and ripples.
    if (wy < H) {
      const mid = W / 2 + dx, r = 326 * cam.s;
      for (const [o, a, e] of [[0, 0.62, 0], [3.5, 0.3, 14], [8, 0.17, 34]]) { X.strokeStyle = `rgba(249,245,235,${a})`; X.lineWidth = 1.1; X.beginPath(); X.ellipse(mid, wy + o * 0.6, r + e * cam.s + Math.sin(t * 0.7 + o) * 1.6, 2.5 + o, 0, 0.02, Math.PI - 0.02); X.stroke(); }
      for (const p of ripples) { if (p.t <= 0) continue; const k = p.t / 3.4, R = (14 + k * 210 * p.f) * cam.s; X.strokeStyle = `rgba(250,246,238,${0.6 * (1 - k) * (1 - k)})`; X.lineWidth = 1.4; X.beginPath(); X.ellipse(mid + p.x * cam.s, wy + 3, R, R * 0.16, 0, 0, 7); X.stroke(); }
    }
    if (!clean && held && !held.inTray && held.drop > 6) {   // a plumb line through the centre of mass
      const p = held.b.position, x = W / 2 + p.x * cam.s, y0 = toScreenY(held.b.bounds.max.y) + 5, y1 = toScreenY(held.b.bounds.max.y + held.drop) - 1;
      X.strokeStyle = 'rgba(47,56,55,.42)'; X.lineWidth = 1; X.setLineDash([1.5, 5]); X.lineCap = 'round'; X.beginPath(); X.moveTo(x, y0); X.lineTo(x, y1); X.stroke(); X.setLineDash([]);
    }
    if (!clean && mode === 'height') gauge();
    if (!clean && held && (!hand || hand.ring)) ring();
    scene.drawSand(X);
  }

  // The turning ring: drag anywhere on it. The knob rides with the stone.
  function ring() {
    const x = W / 2 + held.b.position.x * cam.s, y = toScreenY(held.b.position.y), R = ringSize(), on = held.over || (hand && hand.ring), a = held.b.angle - Math.PI / 4;
    X.save(); X.translate(x, y); X.lineCap = X.lineJoin = 'round';
    X.strokeStyle = 'rgba(247,243,234,.6)'; X.lineWidth = on ? 7 : 5; X.beginPath(); X.arc(0, 0, R, 0, 7); X.stroke();
    X.strokeStyle = on ? '#8f4f37' : 'rgba(47,56,55,.7)'; X.lineWidth = 1.4; X.beginPath(); X.arc(0, 0, R, 0, 7); X.stroke();
    X.rotate(a); X.translate(R, 0); X.fillStyle = '#efe9dc'; X.beginPath(); X.arc(0, 0, 17, 0, 7); X.fill(); X.stroke();
    X.strokeStyle = on ? '#8f4f37' : '#2f3837'; X.beginPath(); X.moveTo(-3.5, -5); X.lineTo(0, -9); X.lineTo(3.5, -5); X.moveTo(0, -9); X.lineTo(0, 9); X.moveTo(-3.5, 5); X.lineTo(0, 9); X.lineTo(3.5, 5); X.stroke();
    X.restore();
  }

  function gauge() {
    const right = W < 700, x = right ? 22 : Math.max(48, W / 2 - 345 * cam.s), y0 = toScreenY(0), f = '400 ' + (W < 700 ? 19 : 25) + 'px "Shippori Mincho","Hiragino Mincho ProN",Georgia,serif';
    X.lineCap = 'butt'; X.textBaseline = 'alphabetic'; X.textAlign = 'left';
    if (best > 0) {
      const y = toScreenY(-best); X.strokeStyle = X.fillStyle = '#7d4029'; X.globalAlpha = 0.85; X.lineWidth = 1; X.setLineDash([3, 5]); X.beginPath(); X.moveTo(x, y); X.lineTo(W - x, y); X.stroke(); X.setLineDash([]); X.globalAlpha = 1;
      X.font = '400 15px "Zen Kaku Gothic New","Helvetica Neue",Arial,sans-serif'; X.textAlign = 'right'; X.fillText((bestFlash ? 'New best, ' : 'Best, ') + cm(best), W - x, y - 7); X.textAlign = 'left';
    }
    if (standing > 0) {
      const y = toScreenY(-standing); X.strokeStyle = X.fillStyle = '#2f3837'; X.lineWidth = 1; X.beginPath(); X.moveTo(x + .5, y0); X.lineTo(x + .5, y); X.moveTo(x, y); X.lineTo(x + 14, y); X.moveTo(x, y0); X.lineTo(x + 8, y0); X.stroke(); X.font = f; X.fillText(cm(standing), x + 10, y + (W < 700 ? 25 : 32));
    }
  }

  /* ---------- frame ---------- */
  function carry(dt) {
    const h = held, k = dt / 16.67;
    let dir = 0; for (const q of keys) dir += TURN[q] || 0; dir = clamp(dir, -1, 1);
    h.spin += (dir * (h.fine ? 0.006 : 0.027) - h.spin) * Math.min(1, 0.2 * k); if (Math.abs(h.spin) > 1e-4) turnBy(h.spin * k);
    for (const q of keys) if (MOVE[q]) { const v = (h.fine ? 1 : 4.2) * k; h.want.x += MOVE[q][0] * v; h.want.y += MOVE[q][1] * v; h.inTray = false; }
    const lim = (W / 2) / cam.s; h.want.x = clamp(h.want.x, -lim, lim);
    const b = h.b, da = h.angle - b.angle; Body.setAngle(b, b.angle + da * Math.min(1, 0.38 * k));
    let dx = h.want.x - b.position.x, dy = h.want.y - b.position.y; const D = Math.hypot(dx, dy);
    if (h.inTray) { Body.setPosition(b, { x: h.want.x, y: h.want.y }); h.drop = 0; return; }
    if (D > 230) { world.settleHeld(b, h.want.x, h.want.y); }          // came round the far side: follow the hand
    else {                                                             // move with a little weight, in steps too small to tunnel
      const e = Math.min(1, 0.34 * k); dx *= e; dy *= e; const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 9));
      for (let i = 0; i < n; i++) world.settleHeld(b, b.position.x + dx / n, b.position.y + dy / n);
    }
    if (h.keyboard) { h.want.x = b.position.x + clamp(h.want.x - b.position.x, -30, 30); h.want.y = b.position.y + clamp(h.want.y - b.position.y, -30, 30); }
    h.drop = world.dropDistance(b);
  }
  function frame(now) { requestAnimationFrame(frame); tick(now); }
  function tick(now) {
    const dt = last ? Math.min(50, now - last) : 16; last = now || 1; time += dt / 1000;
    if (held) { carry(dt); dirty = true; }
    if (!world.still) { world.advance(dt); dirty = true; }
    if (!held) {
      const e = 1 - Math.exp(-dt / 620);
      if (Math.abs(cam.ts - cam.s) > 2e-4 || Math.abs(cam.tp - cam.pan) > 0.1) { cam.s += (cam.ts - cam.s) * e; cam.pan += (cam.tp - cam.pan) * e; dirty = true; }
    }
    if (ripples.length) { for (const p of ripples) p.t += dt / 1000; ripples = ripples.filter(p => p.t < 3.4); dirty = true; }
    if (dirty || !calmQuery.matches) { dirty = false; draw(); }
  }

  /* ---------- picture ---------- */
  let shot = null, saver; const hosted = !!(window.claude && window.claude.use);
  async function photo() {
    if (held || !world.stones.length) return;
    draw(true); const c = document.createElement('canvas'); c.width = view.width; c.height = view.height; const x = c.getContext('2d'); x.drawImage(view, 0, 0); x.scale(dpr, dpr);
    x.fillStyle = '#3a4341'; x.textBaseline = 'middle'; const y = H - sandH * 0.42;
    x.textAlign = 'left'; x.font = '500 26px "Shippori Mincho","Hiragino Mincho ProN",Georgia,serif'; x.fillText('Still', 28, y);
    x.textAlign = 'right'; x.font = '400 15px "Zen Kaku Gothic New","Helvetica Neue",Arial,sans-serif';
    x.fillText(`${cm(world.height())}, ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}`, W - 28, y + 1);
    dirty = true; shot = await new Promise(r => c.toBlob(r, 'image/png')); if (!shot) return;
    const img = $('photo-img'); if (img.src) URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(shot); $('photo-note').textContent = '';
    $('photo-save').hidden = hosted && saver === null; if ($('photo-save').hidden) $('photo-note').textContent = touch ? 'Press and hold the picture to keep it.' : 'Right-click the picture to keep it.';
    $('photo').showModal();
  }
  if (hosted) window.claude.use('downloads').then(d => { saver = d; }, () => { saver = null; });
  $('photo-save').onclick = async () => {
    const d = new Date(), name = `still-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.png`;
    if (!hosted) { const a = document.createElement('a'); a.href = $('photo-img').src; a.download = name; a.click(); $('photo-note').textContent = 'Saved to your downloads.'; return; }
    const manual = touch ? 'Press and hold the picture to keep it.' : 'Right-click the picture to keep it.';
    if (!saver) { $('photo-note').textContent = manual; return; }
    try { await saver.save({ filename: name, data: shot }); $('photo-note').textContent = 'Saved.'; } catch (e) { $('photo-note').textContent = e && e.code === 'declined' ? '' : manual; }
  };
  $('photo-close').onclick = () => $('photo').close();

  /* ---------- buttons ---------- */
  function toggleSound() { sound.set(!sound.on); store.set('sound', sound.on); $('sound').setAttribute('aria-pressed', sound.on); }
  $('sound').setAttribute('aria-pressed', sound.on); $('sound').onclick = toggleSound;
  $('undo').onclick = undo; $('restart').onclick = $('end-again').onclick = restart; $('snap').onclick = $('end-snap').onclick = photo;
  $('help').onclick = () => { if (tut) endTeach(); else teach(); }; $('skip').onclick = endTeach; $('home').onclick = () => enter('intro');
  for (const m of ['zen', 'height']) { $('go-' + m).onclick = () => { sound.start(); enter(m); }; $('mode-' + m).onclick = () => enter(m); }
  document.addEventListener('visibilitychange', () => { if (sound.ctx) document.hidden ? sound.ctx.suspend() : sound.on && sound.ctx.resume(); last = last && performance.now(); });

  mode = ''; layout(); enter('intro'); aim(true);
  let rs; new ResizeObserver(() => { clearTimeout(rs); rs = setTimeout(() => { const r = view.getBoundingClientRect(); if (Math.abs(r.width - W) > 1 || Math.abs(r.height - H) > 1) layout(); }, 90); }).observe(view);
  if (document.fonts) document.fonts.ready.then(() => { dirty = true; });
  requestAnimationFrame(frame);
  Still.debug = { tick, world, sound, cam, get held() { return held; }, get state() { return { mode, standing, best, tray: room() && room().tray.map(s => s.name), history: room() && room().history.length, still: world.still, stones: world.stones.length }; }, toScreen: (x, y) => ({ x: W / 2 + x * cam.s, y: toScreenY(y) }) };
})();
