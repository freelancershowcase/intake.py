// intake.py stage: the room and the town, drawn pixel by pixel on a canvas at 1x and shown at a
// whole-number scale. Everything that moves lives here: snow, the lamp, the clock, the monitor,
// Rana, your hands, the plant, tilt parallax, stepped zooms and reactions to your code.
(function () {
  const C = {
    night: '#2e2430', wall: '#3a2d3c', wall2: '#5a3c52', plum: '#4a3150', smoke: '#6e4a5e', ink: '#1d171f',
    snow: '#ede2e0', snow2: '#f2e3df', slush: '#dad0d2', slushD: '#b8a6ae', grey: '#8e7a86', muted: '#c9afb6',
    rose: '#c48886', roseD: '#9e6870', roseL: '#cf786d', ochre: '#b99263', wood: '#957148', woodD: '#6e5234',
    woodM: '#a88252', lamp: '#f2c46e', sodium: '#e8893c', teal: '#9fd3c9', tealM: '#3f8a86', tealD: '#2f6e6b',
    skin: '#d9a894', skinD: '#b98576', leaf: '#6f7f5e', leafD: '#55634a', brick: '#8c3a46', brickD: '#682b3c', mauve: '#8a5a72',
  };
  const FPS = 12;
  const motionOff = () => (self.Settings ? Settings.motionReduced() : false);
  const snd = (n, o) => { if (self.Sound) Sound.play(n, o); };

  // ---------- deterministic randomness, so hand-placed details stay put between frames ----------
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- stage setup ----------
  let root, canvas, ctx, buf, bctx, tagLayer, hud;
  let W = 135, H = 240, S = 3;
  let scene = 'town';
  let tapHandler = () => {};
  const st = {
    t: 0, panel: null, calm: false, next: null, lampOn: true, monitorOn: true, cards: 2, drawerOpen: false,
    tilt: { x: 0, y: 0 }, tiltTarget: { x: 0, y: 0 },
    zoom: { z: 1, fx: 0, fy: 0 }, shake: 0,
    flicker: 0, tube: 0, pan: 0, ranaLook: 0, ranaNextLook: 90, typing: 0, running: 0, crt: 1, blackout: 0,
  };
  let snow = [], stars = [], seeded = null;

  function init(el) {
    root = el;
    root.innerHTML = '<canvas class="stage-canvas" aria-hidden="true"></canvas><div class="tags"></div>';
    canvas = root.querySelector('canvas');
    tagLayer = root.querySelector('.tags');
    ctx = canvas.getContext('2d');
    buf = document.createElement('canvas');
    bctx = buf.getContext('2d');
    resize();
    addEventListener('resize', resize);
    tagLayer.addEventListener('click', (e) => {
      const b = e.target.closest('[data-obj]');
      if (b) tapHandler(b.dataset.obj);
    });
    // tilt parallax: phone orientation, or the pointer on a computer
    addEventListener('deviceorientation', (e) => {
      if (e.gamma == null) return;
      st.tiltTarget.x = Math.max(-1, Math.min(1, e.gamma / 25));
      st.tiltTarget.y = Math.max(-1, Math.min(1, ((e.beta || 45) - 45) / 30));
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      st.tiltTarget.x = (e.clientX / innerWidth) * 2 - 1;
      st.tiltTarget.y = (e.clientY / innerHeight) * 2 - 1;
    });
    let last = 0;
    const loop = (now) => {
      if (now - last >= 1000 / FPS) { last = now; tick(); draw(); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  function resize() {
    const r = root.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    S = Math.max(2, Math.min(8, Math.round(h / 280)));
    while (S > 2 && w / S < 120) S--;
    W = Math.ceil(w / S); H = Math.ceil(h / S);
    canvas.width = W; canvas.height = H; buf.width = W; buf.height = H;
    canvas.style.width = W * S + 'px'; canvas.style.height = H * S + 'px';
    ctx.imageSmoothingEnabled = false; bctx.imageSmoothingEnabled = false;
    seed();
    placeTags();
    draw();
  }

  function seed() {
    const r = rng(9 + W * 31 + H);
    stars = [];
    // stars on a jittered grid, never a regular one
    for (let gy = 0; gy < H * 0.5; gy += 9) for (let gx = 0; gx < W; gx += 11) {
      if (r() < 0.55) stars.push({ x: gx + Math.floor(r() * 9), y: gy + Math.floor(r() * 7), b: r() < 0.2, p: Math.floor(r() * 40) });
    }
    snow = [];
    const n = Math.round((W * H) / 260);
    for (let i = 0; i < n; i++) snow.push({ x: r() * W, y: r() * H, v: 0.35 + r() * 0.6, d: r() * 6.28, z: r() < 0.25 ? 2 : 1 });
    seeded = r;
  }

  // ---------- small drawing kit ----------
  let g = null; // the context currently drawn into
  let OX = 0, OY = 0; // parallax offset for the layer being drawn
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x + OX, y + OY, w, h); };
  const P = (x, y, c) => R(x, y, 1, 1, c);
  function dither(x, y, w, h, c, phase = 0, every = 2) {
    g.fillStyle = c;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((i + j + phase) % every === 0) g.fillRect(x + i + OX, y + j + OY, 1, 1);
  }
  function ellipseDither(cx, cy, rx, ry, c, phase = 0) {
    g.fillStyle = c;
    for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) {
      const d = (i * i) / (rx * rx) + (j * j) / (ry * ry);
      if (d <= 1 && ((d < 0.45) || (i + j + phase) % 2 === 0)) g.fillRect(cx + i + OX, cy + j + OY, 1, 1);
    }
  }
  function glyphs(text, x, y, c) {
    const F = {
      I: ['###', '.#.', '.#.', '.#.', '###'], N: ['#..#', '##.#', '#.##', '#..#', '#..#'], T: ['###', '.#.', '.#.', '.#.', '.#.'],
      A: ['.#.', '#.#', '###', '#.#', '#.#'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], E: ['###', '#..', '##.', '#..', '###'],
    };
    let cx = x;
    for (const ch of text) {
      const f = F[ch]; if (!f) { cx += 2; continue; }
      f.forEach((row, j) => [...row].forEach((v, i) => { if (v === '#') P(cx + i, y + j, c); }));
      cx += f[0].length + 1;
    }
    return cx - x - 1;
  }

  // ---------- the desk at night, first person ----------
  function deskLayout() {
    const cx = W >> 1, dy = H - 96;
    return {
      cx, dy,
      objects: {
        monitor: { x: cx - 28, y: dy - 42, w: 48, h: 46, tag: 'monitor' },
        memo: { x: cx - 62, y: dy + 34, w: 30, h: 26, tag: 'memo' },
        tray: { x: cx + 26, y: dy + 30, w: 34, h: 22, tag: 'cards' },
        handbook: { x: cx - 62, y: dy + 4, w: 18, h: 24, tag: 'handbook' },
        record: { x: cx - 60, y: dy + 66, w: 26, h: 16, tag: 'record' },
        drawer: { x: cx + 22, y: H - 18, w: 40, h: 18, tag: 'drawer' },
      },
    };
  }

  function drawDesk() {
    const { cx, dy, objects: o } = deskLayout();
    const tx = st.tilt.x, ty = st.tilt.y;
    const lit = st.lampOn && st.flicker <= 0;

    // ceiling and back wall
    OX = OY = 0;
    R(0, 0, W, H, C.wall);
    const tubeY = Math.max(4, dy - 168);
    R(cx - 34, tubeY - 2, 68, 2, C.smoke);
    R(cx - 32, tubeY, 64, 3, st.tube > 0 ? C.grey : C.snow2);
    R(cx - 32, tubeY + 3, 64, 1, C.slushD);
    R(0, tubeY + 8, W, 1, C.wall2);

    // window: the town outside moves more than the wall when you tilt
    const wx = cx - 58, wy = dy - 132, ww = 108, wh = 70;
    g.save(); g.beginPath(); g.rect(wx, wy, ww, wh); g.clip();
    OX = Math.round(tx * -3); OY = Math.round(ty * -2);
    R(wx - 4, wy - 4, ww + 8, wh + 8, C.night);
    for (const s of stars) if (s.y < wh && s.x < ww) {
      const tw = (st.t + s.p) % 40 < 2;
      P(wx + s.x, wy + s.y, s.b && !tw ? C.snow : tw ? C.night : C.muted);
    }
    // houses outside, hand varied
    const hb = wy + wh;
    const houses = [[-3, 16, 18], [14, 22, 14], [27, 12, 20], [46, 18, 16], [61, 26, 12], [72, 14, 22], [93, 20, 18]];
    houses.forEach(([hx, hh, hw], i) => {
      const x = wx + hx, y = hb - hh;
      R(x, y, hw, hh, i % 3 === 1 ? C.roseD : C.rose);
      R(x - 1, y - 3, hw + 2, 3, C.plum);
      R(x - 1, y - 4, hw + 2, 1, C.slush);
      if (i % 2 === 0) { P(x + 3, y + 4, C.lamp); P(x + 4, y + 4, C.lamp); }
      if (i === 3 || i === 6) { P(x + hw - 5, y + 7, C.lamp); }
    });
    // street lamp and its light on the snow
    const lx = wx + 58;
    R(lx, hb - 30, 1, 30, C.ink);
    R(lx - 1, hb - 31, 4, 2, C.ink);
    P(lx + 1, hb - 29, C.sodium); P(lx + 2, hb - 29, C.sodium);
    ellipseDither(lx + 2, hb - 2, 10, 3, C.sodium, st.t & 1 ? 0 : 0);
    // snow outside
    for (const f of snow) if (f.z === 1) {
      const x = Math.floor(f.x % ww), y = Math.floor(f.y % wh);
      P(wx + x, wy + y, C.snow);
    }
    g.restore();

    // window frame and wall details move a little
    OX = Math.round(tx * -1); OY = 0;
    R(wx - 2, wy - 2, ww + 4, 2, C.smoke); R(wx - 2, wy + wh, ww + 4, 3, C.smoke);
    R(wx - 2, wy, 2, wh, C.smoke); R(wx + ww, wy, 2, wh, C.smoke);
    R(wx + 38, wy, 2, wh, C.smoke); R(wx + 74, wy, 2, wh, C.smoke);
    R(wx - 3, wy + wh + 3, ww + 6, 1, C.wall2);

    // the wall clock, ticking
    const kx = cx - 46, ky = dy - 50;
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
      const d = i * i + j * j;
      if (d <= 36) P(kx + i, ky + j, d > 25 ? C.ink : C.snow);
    }
    const tickAngle = (Math.floor(st.t / 30) % 12) * (Math.PI / 6);
    for (let k = 1; k <= 4; k++) P(kx + Math.round(Math.sin(tickAngle) * k), ky - Math.round(Math.cos(tickAngle) * k), C.ink);
    P(kx, ky - 1, C.ink); P(kx, ky - 2, C.ink); P(kx, ky - 3, C.ink);
    P(kx, ky, C.stamp || C.ink);

    // Rana at desk 4, behind a partition
    const px0 = cx + 16, py0 = dy - 36;
    const look = st.ranaLook > 0;
    const bob = st.panel === 'script' ? 0 : (st.t % 10 < 5 ? 0 : 1);
    const rx = cx + 34, ry = dy - 54 + bob;
    R(rx - 6, ry + 9, 13, 8, C.roseL); R(rx - 6, ry + 9, 13, 1, C.rose);
    R(rx - 3, ry, 7, 8, C.skin);
    R(rx - 4, ry - 1, 9, 3, C.ink); R(rx - 4, ry + 2, 2, 5, C.ink);
    if (look) { P(rx - 1, ry + 4, C.ink); P(rx + 2, ry + 4, C.ink); }
    else { R(rx + 3, ry + 2, 1, 3, C.ink); P(rx + 3, ry + 5, C.skinD); P(rx + 4, ry + 4, C.teal); }
    R(rx + 10, ry + 4, 12, 9, C.slushD); R(rx + 11, ry + 5, 10, 7, C.grey);
    R(px0, py0, W - px0, 40, C.plum); R(px0, py0, W - px0, 1, C.wall2); R(px0, py0 + 1, 1, 39, C.wall2);
    R(px0 + 6, py0 + 6, 9, 5, C.slush); R(px0 + 7, py0 + 7, 1, 1, C.smoke); R(px0 + 9, py0 + 7, 4, 1, C.smoke);

    // the desk
    OX = OY = 0;
    R(0, dy, W, H - dy, C.wood);
    R(0, dy, W, 1, C.ochre);
    R(0, dy + 1, W, 1, C.woodM);
    const grain = [[4, 18, 22], [cx - 10, 44, 18], [cx + 30, 70, 16], [W - 30, 12, 20], [8, 80, 14], [cx - 40, 88, 24]];
    grain.forEach(([gx, gy, gl]) => R(gx, dy + gy, gl, 1, C.woodD));
    R(0, H - 20, W, 2, C.woodD);

    // lamp light falls on the desk: dither only where the light changes
    const lampX = cx - 40;
    if (lit) ellipseDither(lampX - 4, dy + 10, 18, 7, C.ochre);

    // plant, the one that came with the desk
    const pX = cx + 52, pY = dy;
    const sway = (st.t % 46 < 3) ? 1 : 0;
    R(pX - 4, pY - 6, 9, 7, C.woodM); R(pX - 5, pY - 7, 11, 2, C.ochre); R(pX - 4, pY, 9, 1, C.woodD);
    const blades = [[-3, -9, 4], [-1, -14, 7], [1, -12, 5], [3, -10, 3], [0, -16, 9]];
    blades.forEach(([bx, by, bl], i) => { for (let k = 0; k < bl; k++) P(pX + bx + (k > bl - 3 ? sway * (i % 2 ? 1 : -1) : 0), pY + by + k, i % 2 ? C.leafD : C.leaf); });

    // handbook binder: the clinic's teal
    const hbk = o.handbook;
    R(hbk.x, hbk.y, hbk.w, hbk.h, C.tealD); R(hbk.x, hbk.y, 3, hbk.h, C.tealM);
    R(hbk.x + 6, hbk.y + 6, 9, 5, C.snow); R(hbk.x + 7, hbk.y + 8, 6, 1, C.smoke);
    R(hbk.x, hbk.y + hbk.h, hbk.w, 1, C.woodD);

    // lamp
    R(lampX - 3, dy + 1, 8, 3, C.plum); R(lampX, dy - 20, 1, 21, C.ink); R(lampX, dy - 21, 6, 1, C.ink);
    R(lampX + 3, dy - 26, 9, 5, C.plum); R(lampX + 3, dy - 26, 9, 1, C.wall2);
    R(lampX + 4, dy - 21, 7, 1, lit ? C.lamp : C.smoke);

    // CRT monitor
    const m = o.monitor;
    R(m.x + 16, m.y + 40, 16, 6, C.slushD); R(m.x + 12, m.y + 45, 24, 2, C.grey);
    R(m.x, m.y, m.w, 40, C.slush); R(m.x, m.y + 38, m.w, 2, C.slushD); R(m.x + m.w - 2, m.y, 2, 40, C.slushD);
    const sx = m.x + 5, sy = m.y + 4, sw = 38, sh = 28;
    R(sx, sy, sw, sh, C.ink);
    if (st.monitorOn) {
      if (st.crt < 1) {
        // turning off: the picture collapses to a line, then a dot
        const lh = Math.max(1, Math.round(sh * st.crt));
        R(sx, sy + ((sh - lh) >> 1), sw, lh, C.tealM);
        if (st.crt < 0.15) R(sx + (sw >> 1) - 1, sy + (sh >> 1), 2, 1, C.teal);
      } else {
        const lines = [14, 22, 9, 18, 26, 12];
        const scroll = st.running > 0 ? Math.floor(st.t) % lines.length : 0;
        lines.forEach((len, i) => {
          const L = lines[(i + scroll) % lines.length];
          const y = sy + 3 + i * 4;
          if (y < sy + sh - 3) R(sx + 3, y, Math.min(L, sw - 6), 1, i === lines.length - 1 && st.running <= 0 ? C.teal : C.tealM);
        });
        if ((st.t % 12) < 6) R(sx + 3, sy + sh - 5, 3, 2, C.teal);
        R(sx, sy + (st.t * 2) % sh, sw, 1, '#26202a');
      }
    }
    R(m.x + m.w - 7, m.y + 34, 2, 2, st.monitorOn ? C.teal : C.smoke);

    // mug and its steam
    const mx = cx + 22, my = dy + 2;
    R(mx, my, 6, 8, C.roseL); R(mx + 6, my + 2, 2, 4, C.roseL); R(mx + 7, my + 3, 1, 2, C.wood); R(mx, my, 6, 1, C.rose);
    if (lit) for (let k = 0; k < 3; k++) {
      const yy = my - 2 - ((st.t + k * 4) % 12);
      const xx = mx + 2 + Math.round(Math.sin((st.t + k * 5) / 3));
      if ((st.t + k) % 3) P(xx, yy, C.slushD);
    }

    // keyboard
    const kbx = cx - 24, kby = dy + 12;
    R(kbx, kby, 40, 11, C.slush); R(kbx, kby + 10, 40, 1, C.slushD);
    for (let row = 0; row < 3; row++) for (let k = 0; k < 12; k++) {
      const pressed = st.typing > 0 && ((k * 7 + row * 3 + st.t) % 11 === 0);
      R(kbx + 2 + k * 3 + (row === 1 ? 1 : 0), kby + 2 + row * 3, 2, 2, pressed ? C.grey : C.slushD);
    }

    // memo
    const me = o.memo;
    R(me.x + 1, me.y + 1, me.w, me.h, C.woodD);
    R(me.x, me.y, me.w, me.h, C.snow);
    R(me.x + 3, me.y + 3, 5, 2, C.tealD);
    [[3, 8, 22], [3, 11, 18], [3, 14, 24], [3, 17, 12], [3, 21, 16]].forEach(([a, b, l]) => R(me.x + a, me.y + b, l, 1, C.slushD));
    R(me.x + me.w - 4, me.y, 4, 1, C.wood); R(me.x + me.w - 3, me.y + 1, 3, 1, C.slush); P(me.x + me.w - 1, me.y + 2, C.slush);

    // card tray with today's cards
    const tr = o.tray;
    R(tr.x, tr.y + 6, tr.w, tr.h - 6, C.smoke); R(tr.x + 1, tr.y + 7, tr.w - 2, tr.h - 8, C.plum);
    for (let k = 0; k < Math.min(st.cards, 5); k++) R(tr.x + 3 + k * 2, tr.y + 1 + k, tr.w - 10, 9, k % 2 ? C.slush : C.snow);
    R(tr.x, tr.y + tr.h - 1, tr.w, 1, C.woodD);

    // personnel record folder
    const rc = o.record;
    R(rc.x, rc.y + 2, rc.w, rc.h - 2, C.woodM); R(rc.x + 2, rc.y, 9, 3, C.woodM);
    R(rc.x + 4, rc.y + 7, 14, 1, C.woodD); R(rc.x + 4, rc.y + 10, 10, 1, C.woodD);
    R(rc.x, rc.y + rc.h, rc.w, 1, C.woodD);

    // drawer front
    const dr = o.drawer;
    const open = st.drawerOpen ? 3 : 0;
    R(dr.x, dr.y + open, dr.w, dr.h, C.woodM); R(dr.x, dr.y + open, dr.w, 1, C.ochre);
    R(dr.x + 14, dr.y + 7 + open, 12, 2, C.slushD);
    if (open) R(dr.x, dr.y, dr.w, open, C.ink);

    // your hands at the keyboard: they breathe when idle and type when the script runs
    const breathe = st.typing > 0 ? 0 : (Math.floor(st.t / 14) % 2);
    const tap = st.typing > 0 ? (st.t % 2) : 0;
    const hy = kby + 6 + breathe;
    R(cx - 24, hy + 5, 9, H - hy, C.plum); R(cx - 24, hy + 5, 1, H - hy, C.wall2);
    R(cx + 8, hy + 5, 9, H - hy, C.plum); R(cx + 16, hy + 5, 1, H - hy, C.wall2);
    R(cx - 23, hy, 8, 6, C.skin); R(cx - 23, hy + 5, 8, 1, C.skinD);
    R(cx + 8, hy, 8, 6, C.skin); R(cx + 8, hy + 5, 8, 1, C.skinD);
    for (let f = 0; f < 4; f++) {
      P(cx - 23 + f * 2, hy - 1 + (tap && f % 2 ? 1 : 0), C.skin);
      P(cx + 9 + f * 2, hy - 1 + (tap && f % 2 === 0 ? 1 : 0), C.skin);
    }

    // the next thing to touch gets a slow sodium outline
    if (st.next && o[st.next] && !st.panel && (st.t % 16) < 11) outline(o[st.next], C.sodium);

  }

  function outline(o, c) {
    OX = OY = 0;
    const x = o.x - 2, y = o.y - 2, w = o.w + 4, h = o.h + 4;
    R(x + 1, y, w - 2, 1, c); R(x + 1, y + h - 1, w - 2, 1, c);
    R(x, y + 1, 1, h - 2, c); R(x + w - 1, y + 1, 1, h - 2, c);
  }

  const patterns = {};
  function dimPattern(every) {
    if (patterns[every]) return patterns[every];
    const p = document.createElement('canvas'); p.width = every; p.height = every;
    const pc = p.getContext('2d');
    pc.fillStyle = C.ink;
    for (let j = 0; j < every; j++) for (let i = 0; i < every; i++) if ((i + j) % every === 0) pc.fillRect(i, j, 1, 1);
    patterns[every] = bctx.createPattern(p, 'repeat');
    return patterns[every];
  }

  // ---------- the town at dusk, tall ----------
  function townLayout() {
    const cx = W >> 1, hz = Math.round(H * 0.6);
    return { cx, hz, clinicWindow: { x: cx + 18, y: hz - 30 } };
  }

  function drawTown() {
    const { cx, hz } = townLayout();
    const tx = st.tilt.x, ty = st.tilt.y;
    OX = OY = 0;
    R(0, 0, W, H, C.night);
    const PY = Math.round(st.pan);
    OX = Math.round(tx * -1); OY = PY;
    for (const s of stars) {
      if (s.y > hz - 40) continue;
      const tw = (st.t + s.p) % 48 < 2;
      P(s.x, s.y, s.b && !tw ? C.snow : tw ? C.night : C.muted);
    }
    // far ridge
    OX = Math.round(tx * -2); OY = Math.round(ty * -1) + PY;
    g.fillStyle = C.smoke;
    for (let x = -4; x < W + 4; x++) {
      const h = 10 + Math.round(6 * Math.sin(x / 13) + 4 * Math.sin(x / 5.3 + 1));
      g.fillRect(x + OX, hz - 26 - h + OY, 1, h + 26);
    }
    for (let x = 6; x < W; x += 23) { P(x, hz - 34 - Math.round(6 * Math.sin(x / 13)), C.slushD); }
    // houses and pines
    OX = Math.round(tx * -3); OY = Math.round(ty * -1) + PY;
    const hs = [[-4, 18, 20], [15, 24, 16], [30, 14, 18], [cx - 30, 20, 16], [cx + 48, 22, 18], [cx + 64, 16, 20], [W - 18, 26, 22]];
    hs.forEach(([hx, hh, hw], i) => {
      const y = hz - hh;
      R(hx, y, hw, hh, [C.rose, C.roseD, C.brick][i % 3]);
      R(hx - 1, y - 4, hw + 2, 4, C.plum); R(hx - 1, y - 5, hw + 2, 1, C.slush);
      if (i % 2 === 0) { R(hx + 3, y + 5, 2, 2, C.lamp); }
      if (i % 3 === 1) { R(hx + hw - 6, y + 9, 2, 2, C.lamp); }
    });
    [[10, 16], [cx - 38, 20], [cx + 46, 14], [W - 26, 18]].forEach(([px, ph]) => {
      for (let k = 0; k < ph; k++) { const wdt = Math.floor(k / 2) + 1; R(px - wdt, hz - ph + k, wdt * 2 + 1, 1, C.plum); }
      P(px, hz - ph, C.slush); P(px - 2, hz - ph + 5, C.slush); P(px + 3, hz - ph + 9, C.slush);
    });
    // the clinic: the only building with teal windows
    const kx = cx - 8, kw = 52, kh = 60, ky = hz - kh;
    R(kx, ky, kw, kh, C.ochre); R(kx, ky, 3, kh, C.woodM); R(kx + kw - 2, ky, 2, kh, C.wood);
    R(kx - 1, ky - 2, kw + 2, 2, C.slush);
    R(kx + 9, ky + 5, 34, 9, C.ink);
    glyphs('INTAKE', kx + 12, ky + 7, C.snow);
    const lit = [[0, 0], [2, 1], [1, 2], [3, 2], [0, 3]];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const wx = kx + 6 + c * 11 + (r === 2 && c === 3 ? 1 : 0), wy = ky + 19 + r * 9;
      const on = lit.some(([a, b]) => a === c && b === r);
      const flick = on && r === 2 && c === 1 && (st.t % 70) < 3;
      R(wx, wy, 6, 5, on && !flick ? C.teal : C.ink);
      if (on && !flick) R(wx, wy + 4, 6, 1, C.tealM);
    }
    R(kx + 21, hz - 9, 9, 9, C.wood); R(kx + 22, hz - 8, 7, 8, C.tealD);
    // snow bank and road
    OX = Math.round(tx * -4); OY = PY;
    R(-6, hz, W + 12, 9, C.slush); R(-6, hz, W + 12, 1, C.snow);
    for (let x = 2; x < W; x += 17) R(x, hz + 4 + (x % 3), 7, 1, C.slushD);
    R(-6, hz + 9, W + 12, H - hz, C.wall);
    R(-6, hz + 9, W + 12, 1, C.smoke);
    [[cx - 50, 22], [cx + 6, 40], [cx + 60, 30]].forEach(([x, y]) => R(x, hz + 14 + (y % 9), 14 + (y % 7), 1, C.plum));
    // street lamps
    [[cx - 34], [cx + 40]].forEach(([lx], i) => {
      R(lx, hz - 30, 1, 34, C.ink); R(lx - 1, hz - 31, 5, 2, C.ink);
      R(lx + 1, hz - 29, 2, 1, C.sodium);
      ellipseDither(lx + 2, hz + 2, 9, 3, C.sodium, i);
    });
    OX = OY = 0;
  }

  // ---------- the doormat: a letter came under the door ----------
  function drawLetter() {
    OX = OY = 0;
    R(0, 0, W, H, C.woodD);
    const planks = [0, 13, 29, 41, 58, 70, 87, 99, 116, 128, 145, 157, 170];
    planks.forEach((x, i) => { R(x, 0, 1, H, C.ink); if (i % 3 === 1) R(x + 4, (i * 37) % H, 1, 9, C.wood); });
    for (let i = 0; i < 9; i++) R((i * 29 + 7) % W, (i * 53) % H, 6, 1, C.wood);
    // light from the street under the door
    R(0, 0, W, 6, C.ink);
    dither(0, 6, W, 3, C.sodium, st.t & 1);
    // the mat
    const mw = Math.min(W - 16, 110), mx = (W - mw) >> 1, my = 40;
    R(mx, my, mw, 70, C.plum); R(mx + 3, my + 3, mw - 6, 64, C.smoke); R(mx + 5, my + 5, mw - 10, 60, C.plum);
    // the envelope, a little crooked, with the clinic's teal mark
    const ex = (W >> 1) - 18, ey = my + 22;
    R(ex + 1, ey + 1, 36, 22, C.ink);
    R(ex, ey, 36, 22, C.snow);
    for (let k = 0; k < 9; k++) { P(ex + k * 2, ey + k, C.slushD); P(ex + 35 - k * 2, ey + k, C.slushD); }
    R(ex + 27, ey + 14, 6, 5, C.tealD);
    OX = OY = 0;
  }

  // ---------- frame loop ----------
  function tick() {
    st.t++;
    st.tilt.x += (st.tiltTarget.x - st.tilt.x) * 0.25;
    st.tilt.y += (st.tiltTarget.y - st.tilt.y) * 0.25;
    const slow = st.panel === 'script' ? 0.3 : 1;
    if (!motionOff()) for (const f of snow) {
      f.y += f.v * slow * f.z; f.d += 0.15;
      f.x += Math.sin(f.d) * 0.25 * slow;
      if (f.y > H) { f.y = -2; f.x = seeded() * W; }
    }
    if (st.flicker > 0) st.flicker--;
    if (st.tube > 0) st.tube--;
    else if (scene === 'desk' && Math.random() < 0.006) { st.tube = motionOff() ? 0 : 1 + Math.floor(Math.random() * 2); snd('tube', { vol: 0.7 }); }
    if (st.typing > 0) st.typing--;
    if (st.running > 0) st.running--;
    if (st.ranaLook > 0) st.ranaLook--;
    else if (st.panel !== 'script' && !motionOff() && --st.ranaNextLook <= 0) {
      st.ranaLook = 16; st.ranaNextLook = 90 + Math.floor(Math.random() * 90);
    }
    if (st.shake > 0) st.shake--;
  }

  function draw() {
    if (!ctx) return;
    g = bctx;
    if (scene === 'desk') drawDesk(); else if (scene === 'letter') drawLetter(); else drawTown();
    // foreground snow on the town only (indoors it stays outside the window)
    if (scene === 'town') {
      OX = OY = 0;
      for (const f of snow) P(Math.floor(f.x), Math.floor(f.y), f.z === 2 ? C.snow : C.slushD);
    }
    // compose with zoom and shake, always in whole pixels
    g = ctx;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    const z = st.zoom.z;
    const sx = st.shake > 0 ? (st.shake % 2 ? 1 : -1) : 0;
    if (z === 1) ctx.drawImage(buf, sx, 0);
    else {
      const vw = W / z, vh = H / z;
      const x0 = Math.round(Math.max(0, Math.min(W - vw, st.zoom.fx - vw / 2)));
      const y0 = Math.round(Math.max(0, Math.min(H - vh, st.zoom.fy - vh / 2)));
      ctx.drawImage(buf, x0, y0, Math.ceil(vw), Math.ceil(vh), sx, 0, Math.ceil(vw) * z, Math.ceil(vh) * z);
    }
    // the room dims behind paper, a little less while you code, and goes dark when the lamp is off.
    // A flat layer of ink keeps the text above it calm to read.
    let dim = 0;
    if (scene === 'desk' && !st.lampOn) dim = 0.5;
    if (st.panel) dim = Math.max(dim, st.panel === 'script' ? 0.45 : 0.62);
    if (st.blackout) dim = st.blackout >= 2 ? 1 : 0.7;
    if (dim) { ctx.globalAlpha = dim; ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  }

  // ---------- tags over objects ----------
  function placeTags() {
    if (!tagLayer) return;
    if (scene !== 'desk' || st.panel || st.zoom.z > 1) { tagLayer.innerHTML = ''; return; }
    const { objects } = deskLayout();
    tagLayer.innerHTML = Object.entries(objects).map(([id, o]) => {
      const pad = 2;
      const style = `left:${(o.x - pad) * S}px;top:${(o.y - pad) * S}px;width:${(o.w + pad * 2) * S}px;height:${(o.h + pad * 2) * S}px`;
      return `<button class="obj" data-obj="${id}" style="${style}" aria-label="Open the ${o.tag}"><span class="tape${st.next === id ? ' next' : ''}">${o.tag}</span></button>`;
    }).join('');
  }

  // ---------- what the game calls ----------
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function zoomTo(id) {
    const L = scene === 'desk' ? deskLayout().objects[id] : null;
    const T = townLayout();
    const f = L ? { x: L.x + L.w / 2, y: L.y + L.h / 2 } : id === 'door' ? { x: T.cx + 17, y: T.hz - 6 } : T.clinicWindow;
    st.zoom.fx = f.x; st.zoom.fy = f.y;
    tagLayer.innerHTML = '';
    if (motionOff()) return;
    for (const z of [2, 3]) { st.zoom.z = z; draw(); await wait(85); }
  }
  async function zoomOut() {
    if (!motionOff()) for (const z of [2]) { st.zoom.z = z; draw(); await wait(70); }
    st.zoom.z = 1; draw(); placeTags();
  }

  self.Stage = {
    init,
    onTap(fn) { tapHandler = fn; },
    setScene(name) { scene = name; st.zoom.z = 1; draw(); placeTags(); },
    set(opts) { Object.assign(st, opts); placeTags(); draw(); },
    get scale() { return S; },
    zoomTo, zoomOut,
    shake() { if (!motionOff()) st.shake = 4; },
    error() { st.flicker = motionOff() ? 0 : 5; if (!motionOff()) st.shake = 4; },
    look() { st.ranaLook = 30; },
    typing(frames = 6) { st.typing = Math.max(st.typing, frames); },
    run(frames) { st.running = frames; st.typing = frames; },
    async shutdown() {
      // monitor collapses, then the lamp clicks off
      snd('crt-off');
      for (const c of [0.6, 0.3, 0.1, 0.05]) { st.crt = c; draw(); await wait(motionOff() ? 0 : 90); }
      st.monitorOn = false; st.crt = 1; draw();
      await wait(motionOff() ? 0 : 250);
      st.lampOn = false; snd('lamp'); draw();
      await wait(motionOff() ? 0 : 400);
    },
    async pan(from, to, ms) {
      if (motionOff()) { st.pan = to; draw(); return; }
      const steps = Math.max(1, Math.round(ms / (1000 / FPS)));
      for (let i = 0; i <= steps; i++) { st.pan = from + (to - from) * (1 - Math.pow(1 - i / steps, 2)); await wait(1000 / FPS); }
    },
    async blackout() { for (const b of [1, 2]) { st.blackout = b; draw(); await wait(motionOff() ? 0 : 140); } },
    async wake() {
      st.blackout = 1; st.lampOn = true; st.monitorOn = true; draw();
      if (scene === 'desk') { snd('lamp'); snd('crt-on', { delay: 0.25 }); }
      await wait(motionOff() ? 0 : 140);
      st.blackout = 0; draw();
    },
  };
})();
