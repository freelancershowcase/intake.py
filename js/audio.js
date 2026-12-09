// Settings and sound for intake.py. Music: the rendered piano loops plus a soft live layer that
// leans in when you run code. Room tone: fluorescent hum and wind. Effects: the Room Service
// library where it fits, a few designed for this game. Every effect can carry a caption.
(function () {
  // ---------- settings ----------
  const KEY = 'intakepy.settings';
  const defaults = { sound: true, music: true, captions: false, reduce: false, chosen: false, seenIdent: false };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* private mode */ }
  const Settings = Object.assign({}, defaults, saved);
  Settings.save = () => { try { localStorage.setItem(KEY, JSON.stringify(Settings)); } catch (e) { /* private mode */ } };
  Settings.motionReduced = () => Settings.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;
  self.Settings = Settings;

  // ---------- sound ----------
  const CAPTIONS = {
    tube: 'light flickers', radiator: 'radiator knocks', paper: 'paper', cards: 'cards slide', printer: 'printer',
    chat: 'message from Rana', 'drawer-open': 'drawer opens', 'drawer-close': 'drawer closes', stamp: 'stamp',
    knock: 'knock at the door', door: 'door opens', gust: 'wind', clockin: 'clocked in', lamp: 'lamp clicks',
    'crt-off': 'monitor powers down', 'crt-on': 'monitor warms up', pin: 'pinned', step: 'footsteps',
  };
  const VOLUME = { hum: 0.22, wind: 0.14, key: 0.35, step: 0.5, tube: 0.55, radiator: 0.35 };
  let ac = null, master, musicBus, sfxBus, ambBus;
  const buffers = {};
  const loops = {};
  let musicName = null, musicNode = null, musicGainNode = null;
  let live = null;
  let captionEl = null, captionTimer = null;

  function ctx() {
    if (ac) return ac;
    const AC = self.AudioContext || self.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain(); master.connect(ac.destination);
    musicBus = ac.createGain(); musicBus.gain.value = Settings.music ? 0.8 : 0; musicBus.connect(master);
    sfxBus = ac.createGain(); sfxBus.gain.value = Settings.sound ? 1 : 0; sfxBus.connect(master);
    ambBus = ac.createGain(); ambBus.gain.value = Settings.sound ? 1 : 0; ambBus.connect(master);
    return ac;
  }

  function load(name) {
    if (!buffers[name]) {
      buffers[name] = fetch(`audio/${name}.ogg`)
        .then((r) => r.arrayBuffer())
        .then((b) => new Promise((res, rej) => ctx().decodeAudioData(b, res, rej)))
        .catch(() => null);
    }
    return buffers[name];
  }

  function caption(name) {
    if (!Settings.captions) return;
    const text = CAPTIONS[name.replace(/\d$/, '')] || CAPTIONS[name];
    if (!text) return;
    captionEl = captionEl || document.getElementById('captions');
    if (!captionEl) return;
    captionEl.textContent = `[${text}]`;
    captionEl.hidden = false;
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => { captionEl.hidden = true; }, 1800);
  }

  async function play(name, { vol = 1, rate = 1, delay = 0, silentCaption = false } = {}) {
    if (!silentCaption) caption(name);
    if (!Settings.sound || !ctx()) return;
    const buf = await load(name);
    if (!buf) return;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ac.createGain();
    g.gain.value = vol * (VOLUME[name.replace(/\d$/, '')] || 1);
    src.connect(g); g.connect(sfxBus);
    src.start(ac.currentTime + delay);
  }

  function key() {
    play('key' + (1 + Math.floor(Math.random() * 4)), { rate: 0.94 + Math.random() * 0.12, silentCaption: true });
  }
  function step(i) { play('step' + (1 + (i % 3)), { rate: 0.96 + Math.random() * 0.08 }); }

  async function loop(name, bus, vol) {
    if (loops[name] || !ctx()) return;
    loops[name] = 'loading';
    const buf = await load(name);
    if (!buf) { loops[name] = null; return; }
    const src = ac.createBufferSource();
    src.buffer = buf; src.loop = true;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, ac.currentTime);
    g.gain.linearRampToValueAtTime(vol, ac.currentTime + 2);
    src.connect(g); g.connect(bus);
    src.start();
    loops[name] = { src, g };
  }
  function stopLoop(name) {
    const l = loops[name];
    if (!l || l === 'loading') return;
    l.g.gain.linearRampToValueAtTime(0, ac.currentTime + 1.2);
    l.src.stop(ac.currentTime + 1.3);
    loops[name] = null;
  }

  // ---------- music ----------
  async function music(name) {
    if (name === musicName) return;
    musicName = name;
    if (!ctx()) return;
    const old = musicGainNode, oldNode = musicNode;
    if (old) { old.gain.linearRampToValueAtTime(0, ac.currentTime + 2); oldNode.stop(ac.currentTime + 2.1); }
    musicNode = musicGainNode = null;
    if (!name) return;
    const buf = await load(name);
    if (!buf || musicName !== name) return;
    const src = ac.createBufferSource();
    src.buffer = buf; src.loop = true;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, ac.currentTime);
    g.gain.linearRampToValueAtTime(1, ac.currentTime + 3);
    src.connect(g); g.connect(musicBus);
    src.start();
    musicNode = src; musicGainNode = g;
    startLive();
  }

  // the live layer: two soft low tones, D and A, that lean when you run code or hit an error
  function startLive() {
    if (live || !ctx()) return;
    const g = ac.createGain(); g.gain.value = 0.0;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    const a = ac.createOscillator(); a.type = 'triangle'; a.frequency.value = 73.42;
    const b = ac.createOscillator(); b.type = 'sine'; b.frequency.value = 110;
    a.connect(lp); b.connect(lp); lp.connect(g); g.connect(musicBus);
    a.start(); b.start();
    g.gain.linearRampToValueAtTime(0.05, ac.currentTime + 4);
    live = { g, a, b, lp };
  }
  function lean(kind) {
    if (!live || !ac) return;
    const t = ac.currentTime;
    if (kind === 'run') {
      live.b.frequency.setTargetAtTime(116.54, t, 0.3);   // up a half step while the script runs
      live.lp.frequency.setTargetAtTime(700, t, 0.4);
      live.g.gain.setTargetAtTime(0.08, t, 0.3);
    } else if (kind === 'error') {
      live.b.frequency.setTargetAtTime(103.83, t, 0.05);  // a tritone against the D: something is wrong
      live.g.gain.setTargetAtTime(0.1, t, 0.05);
      setTimeout(() => lean('settle'), 1600);
    } else if (kind === 'pass') {
      live.b.frequency.setTargetAtTime(110, t, 0.6);
      setTimeout(() => lean('settle'), 1200);
    } else {
      live.b.frequency.setTargetAtTime(110, t, 0.8);
      live.lp.frequency.setTargetAtTime(420, t, 0.8);
      live.g.gain.setTargetAtTime(0.05, t, 0.8);
    }
  }

  function ambience(on) {
    if (on) { loop('hum', ambBus, VOLUME.hum); loop('wind', ambBus, VOLUME.wind); }
    else { stopLoop('hum'); stopLoop('wind'); }
  }

  function apply() {
    if (!ac) return;
    const t = ac.currentTime;
    musicBus.gain.setTargetAtTime(Settings.music ? 0.8 : 0, t, 0.2);
    sfxBus.gain.setTargetAtTime(Settings.sound ? 1 : 0, t, 0.1);
    ambBus.gain.setTargetAtTime(Settings.sound ? 1 : 0, t, 0.2);
  }

  // browsers only allow sound after a tap: the first tap anywhere wakes the audio
  function unlock() {
    const c = ctx();
    if (c && c.state === 'suspended') c.resume();
    if (c && musicName && !musicNode) { const n = musicName; musicName = null; music(n); }
  }
  addEventListener('pointerdown', unlock, { capture: true });
  addEventListener('keydown', unlock, { capture: true });

  self.Sound = {
    play, key, step, music, lean, ambience, apply, unlock,
    preload(names) { if (ctx()) names.forEach(load); },
  };
})();
