// intake.py: the flow from the Jaz Designs card to the last shift, played inside the room.
// Opening card, sound choice, title, cold open, induction with Rana, then the shifts. Tap an
// object to zoom in; tap a sentence on a card to pin it to the notebook in your drawer.
(function () {
  const app = document.getElementById('app');
  const hud = document.getElementById('hud');
  const coachEl = document.getElementById('coach');
  const menuBtn = document.getElementById('menu-btn');
  const LEVELS = self.LEVELS;
  const THREADS = self.THREADS;
  const SAVE_KEY = 'intakepy.v2';
  const LEARNED_AT = 3;
  const rm = () => Settings.motionReduced();
  const wait = (ms) => new Promise((r) => setTimeout(r, rm() ? Math.min(ms, 30) : ms));

  // ---------- saving ----------
  function freshProgress(name) {
    return { name, shift: 0, done: [], concepts: {}, guesses: { total: 0, right: 0, byConcept: {} }, hints: {}, hintFree: [], bugs: [], pins: [] };
  }
  function load() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(P)); } catch (e) { /* private mode */ } }

  let P = load();
  if (P && !P.pins) P.pins = [];
  let S = null;
  let mode = 'ident';     // ident | sound | title | coldopen | desk | end
  let panel = null;       // letter | memo | cards | script | audit | endshift | handbook | record | console | menu
  let back = null;
  let menuReturn = null;
  let drawerTab = 'notebook';
  let lastResult = null;
  let resetArmed = false;
  let busy = false;
  let introToken = 0;
  let letterDone = null;

  const OBJECT_PANEL = { memo: 'memo', tray: 'cards', monitor: 'script', handbook: 'handbook', record: 'record', drawer: 'console' };
  const PANEL_OBJECT = { memo: 'memo', cards: 'tray', script: 'monitor', handbook: 'handbook', record: 'record', console: 'drawer' };

  // ---------- helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const level = () => LEVELS[P.shift];
  const shiftLabel = (L) => (L.shift === 0 ? 'induction' : `shift ${L.shift}`);
  function misspell(name) {
    const n = name.trim();
    if (n.length < 3) return n + 'h';
    return n[0] + n[2] + n[1] + n.slice(3);
  }
  function newSession(practice = false) {
    const L = level();
    S = { blank: null, order: [], code: L.starter || '', guess: null, hintStep: 0, runs: 0, seenBugs: new Set(), passed: false, read: { memo: false, cards: false }, coached: {}, practice };
  }
  function scriptText() {
    const L = level();
    if (L.mode === 'blanks') return L.template.replace('{0}', S.blank == null ? '' : L.chips[S.blank]);
    if (L.mode === 'order') return S.order.map((i) => L.lines[i]).join('\n');
    return S.code;
  }
  function nextObject() {
    if (!S || S.passed) return null;
    if (!S.read.memo) return 'memo';
    if (!S.read.cards) return 'tray';
    return 'monitor';
  }

  // any sentence on a card, a note or the letter can be pinned
  function hash(t) { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0; return 'f' + (h >>> 0).toString(36); }
  function flaggable(text, where) {
    const parts = String(text).match(/[^.!?]+[.!?]*\s*/g) || [String(text)];
    return parts.map((p) => {
      const t = p.trim(); if (!t) return '';
      const k = hash(t);
      const on = P && P.pins.some((x) => x.k === k);
      return `<span class="flag${on ? ' on' : ''}" data-flag="${k}" data-where="${esc(where)}">${esc(t)}</span> `;
    }).join('');
  }
  function memoLine(part, where) {
    if (typeof part === 'string') return where ? `<p>${flaggable(part, where)}</p>` : `<p data-type>${esc(part)}</p>`;
    if (part.code) return `<pre class="code-inline">${esc(part.code)}</pre>`;
    if (part.quote) return `<p class="chat">${where ? flaggable(part.quote, where) : esc(part.quote)}</p>`;
    return '';
  }
  function cardHTML(c, i = 0, deal = false) {
    const meta = [c.date, c.feeling ? `feeling: ${c.feeling}` : null, c.intensity != null ? `intensity ${c.intensity}` : null].filter(Boolean).map(esc).join(' · ');
    const kind = { office: 'office', training: 'training', patient: 'memory', processed: 'processed' }[c.kind] || c.kind;
    return `<article class="card px card-${c.kind}${deal ? ' deal' : ''}" style="--i:${i}">
      <header><span class="card-id">${esc(c.id)}</span><span class="card-kind">${esc(kind)}</span></header>
      <p class="card-meta">${meta}</p><p class="card-text">${flaggable(c.text, c.id)}</p>
      ${c.note ? `<p class="card-note">${flaggable(c.note, c.id)}</p>` : ''}</article>`;
  }
  function pyStatusHTML() {
    const s = Py.status;
    let inner = '';
    if (s === 'error') inner = `<p class="status err">The clinic's Python did not load. Check the connection and reload the page.</p>`;
    else if (s !== 'ready') inner = `<p class="status">Loading the clinic's Python. The first visit takes a minute; after that it opens offline.</p>`;
    return `<div class="py-status">${inner}</div>`;
  }

  // ---------- record keeping ----------
  function bump(map, key, by = 1) { map[key] = (map[key] || 0) + by; }
  function recordGuess(L, right) {
    P.guesses.total++; if (right) P.guesses.right++;
    L.concepts.forEach((c) => { const g = (P.guesses.byConcept[c] = P.guesses.byConcept[c] || { t: 0, r: 0 }); g.t++; if (right) g.r++; });
  }
  function recordPass(L) {
    L.concepts.forEach((c) => { const list = (P.concepts[c] = P.concepts[c] || []); if (!list.includes(L.shift)) list.push(L.shift); });
    if (!L.practice && S.hintStep === 0 && !P.hintFree.includes(L.shift)) P.hintFree.push(L.shift);
    (L.bugs || []).forEach((b) => { if (S.seenBugs.has(b.label) && !P.bugs.includes(b.label)) P.bugs.push(b.label); });
    if (!P.done.includes(L.id)) P.done.push(L.id);
    save();
  }

  // ---------- Rana's walkthrough during the induction ----------
  let coachTimer = null;
  function coach(key) {
    const L = P && level();
    if (!L || !L.coach || !L.coach[key] || S.coached[key]) return;
    S.coached[key] = true;
    coachEl.innerHTML = `<p class="memo-from">Rana · desk 4</p><p class="chat">${esc(L.coach[key])}</p>`;
    coachEl.hidden = false;
    coachEl.classList.remove('in'); void coachEl.offsetWidth; coachEl.classList.add('in');
    Sound.play('chat'); Stage.look();
    clearTimeout(coachTimer);
    coachTimer = setTimeout(hideCoach, 14000);
  }
  function hideCoach() { coachEl.hidden = true; }
  coachEl.addEventListener('click', hideCoach);

  // ---------- panels ----------
  const views = {};
  const backBtn = (label = 'Back to the desk') => `<button class="btn quiet px" data-go="close">${label}</button>`;

  views.ident = () => `<div class="ident" data-go="ident-skip"><p class="ident-name">Jaz Designs</p><p class="ident-sub">presents</p></div>`;

  views.sound = () => `<div class="ident choice">
      <p class="ident-q">intake.py has music and sound.</p>
      <button class="btn primary px" data-go="with-sound">Play with sound</button>
      <button class="btn px" data-go="without-sound">Play without sound</button>
      <p class="status">You can change this any time from the menu.</p></div>`;

  views.title = () => {
    const has = P && P.name;
    return `<div class="title-top"><img class="wordmark" src="assets/wordmark.png" alt="intake.py" width="47" height="16">
        <p class="tagline">Some memories need a second draft.</p></div>
      <div class="title-form">
        ${has
          ? `<button class="btn primary px" data-go="continue">Continue as ${esc(P.name)}</button>
             <button class="btn quiet px" data-go="reset">${resetArmed ? 'Tap again to erase your record' : 'Start over'}</button>`
          : `<label class="field"><span>Name for your badge</span>
               <input id="name" class="px" maxlength="24" autocomplete="off" autocapitalize="words" spellcheck="false"></label>
             <button class="btn primary px" data-go="clockin">Clock in</button>`}
        ${pyStatusHTML()}
        <p class="title-foot">A game by Jaz Designs</p>
      </div>`;
  };

  views.letter = () => `<p class="memo-label">Under the door</p>
      <div class="memo px letter">
        <p class="memo-from">Intake clinic · notice of appointment</p>
        <p>${flaggable(`Dear ${P.name},`, 'letter')}</p>
        <p>${flaggable('You start tonight as intake clerk at desk 9. The previous clerk has moved on. Everything you need is already on the desk.', 'letter')}</p>
        <p>${flaggable('Hours: nights. Bring nothing.', 'letter')}</p>
        <p>${flaggable('Intake supervisor', 'letter')}</p>
      </div>
      <button class="btn primary px" data-go="walk">Walk to the clinic</button>`;

  views.memo = () => {
    const L = level();
    return `<p class="memo-label">Memo · intake supervisor</p><div class="memo px">${L.memo.map((m) => memoLine(m)).join('')}</div>${backBtn(back ? 'Back to the screen' : 'Back to the desk')}`;
  };

  views.cards = () => {
    const cards = level().cards(misspell(P.name));
    return `<p class="memo-label">Tonight's batch · ${cards.length === 1 ? '1 card' : cards.length + ' cards'}</p>
      <p class="pin-hint">Tap a sentence that feels off to pin it to your notebook.</p>
      ${cards.map((c, i) => cardHTML(c, i, !back)).join('')}${backBtn(back ? 'Back to the screen' : 'Back to the desk')}`;
  };

  function blanksHTML(L) {
    const parts = L.template.split('{0}');
    const filled = S.blank == null ? '<span class="slot empty">     </span>' : `<span class="slot">${esc(L.chips[S.blank])}</span>`;
    return `<pre class="code px">${esc(parts[0])}${filled}${esc(parts[1])}</pre>
      <p class="label">Strips</p>
      <div class="chips">${L.chips.map((c, i) => `<button class="chip px${S.blank === i ? ' on' : ''}" data-chip="${i}">${esc(c)}</button>`).join('')}</div>`;
  }
  function orderHTML(L) {
    const used = new Set(S.order);
    return `<p class="label" style="margin-top:0">Your script</p>
      <div class="code px strips">${S.order.length
        ? S.order.map((i, n) => `<button class="strip on" data-out="${n}"><span class="ln">${n + 1}</span>${esc(L.lines[i])}</button>`).join('')
        : '<p class="empty-note">Empty. Tap a strip below to add it.</p>'}</div>
      <p class="label">Strips</p>
      <div class="strips pool">${L.lines.map((t, i) => used.has(i) ? '' : `<button class="strip px" data-in="${i}">${esc(t)}</button>`).join('')}</div>`;
  }
  const SYMBOLS = ['"', '(', ')', '.', '=', '_', ',', '#', ':', '[', ']'];
  const symbolsHTML = () => `<div class="symbols">${SYMBOLS.map((s) => `<button class="sym px" data-sym="${esc(s)}">${esc(s)}</button>`).join('')}<button class="sym wide px" data-sym="tab">indent</button></div>`;
  function editorHTML() {
    return `<textarea id="code" class="code px" rows="6" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">${esc(S.code)}</textarea>
      ${symbolsHTML()}<button class="btn small quiet px" data-go="restore">Restore the starter script</button>`;
  }
  function hintHTML(L) {
    if (!S.hintStep) return '';
    return `<div class="chatlog px"><p class="memo-from">Rana · desk 4</p>${L.hints.slice(0, S.hintStep)
      .map((h, i) => (i === 2 ? `<pre class="code-inline">${esc(h)}</pre>` : `<p class="chat">${esc(h)}</p>`)).join('')}</div>`;
  }

  views.script = () => {
    const L = level();
    const body = L.mode === 'blanks' ? blanksHTML(L) : L.mode === 'order' ? orderHTML(L) : editorHTML();
    const canRun = S.guess != null && Py.status === 'ready';
    return `<div class="crt px"><p class="crt-bar">script.py · ${shiftLabel(L)}</p>
        <div class="crt-body" id="crt-body">${body}${hintHTML(L)}
        <p class="label">${esc(L.guess.question)}</p>
        <div class="guesses">${L.guess.options.map((o, i) => `<button class="guess px${S.guess === i ? ' on' : ''}" data-guess="${i}">${esc(o.text)}</button>`).join('')}</div>
        ${pyStatusHTML()}
        <button class="btn primary px" data-go="run" ${canRun ? '' : 'disabled'}>${S.guess == null ? 'Stamp a guess to run' : 'Run the script'}</button>
        <div class="row">
          <button class="btn small px" data-go="hint" ${S.hintStep >= 3 ? 'disabled' : ''}>Ask Rana</button>
          <button class="btn small px" data-go="peek-memo">Memo</button>
          <button class="btn small px" data-go="peek-cards">Cards</button>
        </div></div></div>${backBtn('Look away from the screen')}`;
  };

  views.audit = () => {
    const L = level();
    const r = lastResult;
    const rows = L.check(r);
    const pass = rows.every((x) => x.ok);
    const guessRight = L.guess.options[S.lastGuess].test(r);
    const e = r.error;
    return `<p class="memo-label">Audit ${S.runs} · ${shiftLabel(L)}</p>
      <div class="stamp ${pass ? 'ok' : 'no'} slam">${pass ? 'Approved' : 'Returned'}</div>
      <table class="diff px"><thead><tr><th></th><th>Expected</th><th>Actual</th></tr></thead>
        <tbody>${rows.map((x) => `<tr><th>${esc(x.label)}</th><td>${esc(x.expected)}</td><td class="${x.ok ? '' : 'bad'}">${esc(x.actual)}</td></tr>
          ${x.why && !x.ok ? `<tr><td colspan="3" class="why">${esc(x.why)}</td></tr>` : ''}`).join('')}</tbody></table>
      <p class="guess-result">Your guess: <code>${esc(L.guess.options[S.lastGuess].text.replace(/\.$/, ''))}</code>. ${guessRight ? 'It matched.' : 'It did not match.'}</p>
      ${e ? `<div class="incident px print">
          <p class="memo-from">Incident form · carbon copy</p>
          <dl><dt>Type</dt><dd>${esc(e.type)}</dd><dt>Message</dt><dd>${esc(e.message)}</dd><dt>Line</dt><dd>${e.line == null ? 'not given' : esc(e.line)}</dd></dl>
          ${L.errorHints[e.type] ? `<p class="memo-from">Rana · desk 4</p><p class="chat">${esc(L.errorHints[e.type])}</p>` : ''}</div>` : ''}
      ${pass ? `<div class="memo px"><p class="memo-from">Audit note</p><p>${esc(L.passNote(r, S.lastCode))}</p></div>` : ''}
      ${pass ? `<button class="btn primary px" data-go="close-shift">Close the shift</button>` : `<button class="btn primary px" data-go="back-to-script">Back to the script</button>`}`;
  };

  views.endshift = () => {
    const L = level();
    const after = L.afterCards ? L.afterCards() : [];
    const where = L.shift === 0 ? 'induction' : `shift ${L.shift}`;
    const parts = L.endNote.map((p) => (p.cards ? after.map((c) => cardHTML(c)).join('') : memoLine(p, where))).join('');
    return `<p class="memo-label">Week 1 · ${shiftLabel(L)} · end of shift</p>
      <div class="endnote">${parts}</div>
      <button class="btn primary px" data-go="clockout">Clock out</button>
      <button class="btn quiet px" data-go="open-record">Open your record</button>`;
  };

  views.record = () => {
    const names = [];
    LEVELS.forEach((L) => L.concepts.forEach((c) => { if (!names.includes(c)) names.push(c); }));
    const pct = (g) => (g && g.t ? Math.round((100 * g.r) / g.t) + '%' : 'no guesses yet');
    const rows = names.map((c) => {
      const n = (P.concepts[c] || []).length;
      const status = n >= LEARNED_AT ? 'learned' : n ? 'in progress' : 'not started';
      const marks = Array.from({ length: LEARNED_AT }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
      return `<tr><th><code>${esc(c)}</code></th><td><span class="marks">${marks}</span> ${esc(status)}</td><td>${esc(pct(P.guesses.byConcept[c]))}</td><td>${P.hints[c] || 0}</td></tr>`;
    }).join('');
    const closed = P.done.filter((id) => id !== 's0').length;
    return `<p class="memo-label">Personnel · desk 9 · clerk competency record</p>
      <p class="sub">Clerk: ${esc(P.name)}. Shifts closed: ${closed}. A procedure is marked learned after correct use in ${LEARNED_AT} separate shifts.</p>
      <table class="record px"><thead><tr><th>Procedure</th><th>Shifts</th><th>Guesses</th><th>Hints</th></tr></thead><tbody>${rows}</tbody></table>
      <dl class="facts px">
        <dt>Guess accuracy</dt><dd>${P.guesses.total ? `${P.guesses.right} of ${P.guesses.total}` : 'no guesses yet'}</dd>
        <dt>Shifts closed without hints</dt><dd>${P.hintFree.length ? P.hintFree.map((s) => 'shift ' + s).join(', ') : 'none yet'}</dd>
        <dt>Bugs found and fixed</dt><dd>${P.bugs.length ? P.bugs.map(esc).join(', ') : 'none yet'}</dd>
      </dl>${backBtn(back ? 'Back' : 'Back to the desk')}`;
  };

  views.handbook = () => {
    const pages = LEVELS.slice(0, P.shift + 1).map((L, i) => `<article class="page px">
        <p class="memo-from">Employee handbook · page ${i + 1}</p><h2>${esc(L.handbook.title)}</h2>
        ${L.handbook.body.map((b) => `<p>${esc(b)}</p>`).join('')}<pre class="code-inline">${esc(L.handbook.example)}</pre></article>`).reverse().join('');
    return `<p class="memo-label">Employee handbook · approved procedures</p>${pages}${backBtn('Back to the desk')}`;
  };

  // the notebook links pinned details into threads; nothing missed is ever revealed
  function notebookHTML() {
    const pins = P.pins;
    if (!pins.length) return `<div class="page px notebook"><p class="memo-from">Notebook · desk 9</p>
      <p>Nothing pinned yet. On a card or a note, tap a sentence that feels off and it lands here.</p></div>`;
    const used = new Set();
    const threads = THREADS.map((t) => ({ t, hits: pins.filter((p) => t.match.some((m) => p.text.includes(m))) })).filter((x) => x.hits.length >= 2);
    const pinRow = (p) => `<li><span class="pin-text">${esc(p.text)}</span><span class="pin-meta">${esc(p.where)} · ${esc(p.when)}</span><button class="unpin" data-unpin="${p.k}">Unpin</button></li>`;
    const threadHTML = threads.map(({ t, hits }) => {
      hits.forEach((h) => used.add(h.k));
      return `<section class="thread"><p class="thread-title">${esc(t.title)}</p><ul class="pins">${hits.map(pinRow).join('')}</ul></section>`;
    }).join('');
    const loose = pins.filter((p) => !used.has(p.k));
    return `<div class="page px notebook"><p class="memo-from">Notebook · desk 9 · ${pins.length} pinned</p>
      ${threadHTML}
      ${loose.length ? `<section class="thread"><p class="thread-title quiet">Loose notes</p><ul class="pins">${loose.map(pinRow).join('')}</ul></section>` : ''}
      </div>`;
  }

  let consoleCode = 'print("testing")';
  let consoleOut = null;
  function consoleHTML() {
    return `<p class="sub">Nothing typed here touches a patient file. Nothing here is audited.</p>
      <textarea id="console" class="code px" rows="6" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">${esc(consoleCode)}</textarea>
      ${symbolsHTML()}${pyStatusHTML()}
      <button class="btn primary px" data-go="console-run" ${Py.status === 'ready' ? '' : 'disabled'}>Run</button>
      ${consoleOut ? `<pre class="output px">${esc(consoleOut.stdout || '')}${consoleOut.error ? esc(`${consoleOut.stdout ? '\n' : ''}${consoleOut.error.type}: ${consoleOut.error.message}${consoleOut.error.line ? ` (line ${consoleOut.error.line})` : ''}`) : ''}${!consoleOut.stdout && !consoleOut.error ? '(no output)' : ''}</pre>` : ''}`;
  }
  views.console = () => `<p class="memo-label">Desk drawer</p>
      <div class="tabs"><button class="tab px${drawerTab === 'notebook' ? ' on' : ''}" data-tab="notebook">Notebook</button><button class="tab px${drawerTab === 'console' ? ' on' : ''}" data-tab="console">Scratch console</button></div>
      ${drawerTab === 'notebook' ? notebookHTML() : consoleHTML()}
      ${backBtn('Close the drawer')}`;

  const onOff = (v) => `<span class="state${v ? ' on' : ''}">${v ? 'on' : 'off'}</span>`;
  views.menu = () => `<p class="memo-label">Menu</p>
      <div class="menu">
        <button class="toggle px" data-toggle="sound">Sound effects ${onOff(Settings.sound)}</button>
        <button class="toggle px" data-toggle="music">Music ${onOff(Settings.music)}</button>
        <button class="toggle px" data-toggle="captions">Sound captions ${onOff(Settings.captions)}</button>
        <button class="toggle px" data-toggle="reduce">Reduce motion ${onOff(Settings.reduce)}</button>
      </div>
      ${P && P.name ? `<button class="btn px" data-go="replay-intro">Replay the intro</button>
      <button class="btn px" data-go="redo-induction">Redo the induction</button>` : ''}
      ${mode !== 'title' ? `<button class="btn px" data-go="title">Back to the title</button>` : ''}
      <button class="btn primary px" data-go="resume">Resume</button>
      <p class="about">intake.py is a game by Jaz Designs. Python runs in the browser through Pyodide. Type is Pixelify Sans and Atkinson Hyperlegible.</p>`;

  views.end = () => `<p class="memo-label">intake.py · first playable</p>
      <div class="memo px"><p>Thursday ends here. Shift 5, Friday, is the next thing being built.</p><p>Your record and your notebook are saved on this device and carry over.</p></div>
      <button class="btn primary px" data-go="open-record">Open your record</button>
      <button class="btn quiet px" data-go="title">Back to the title</button>`;

  // ---------- render ----------
  function renderHUD() {
    menuBtn.hidden = !['title', 'desk', 'end'].includes(mode) || panel === 'menu';
    if (mode === 'coldopen') { hud.innerHTML = `<button class="tape skip" data-skip>Skip the intro</button>`; return; }
    if (mode !== 'desk') { hud.innerHTML = ''; return; }
    const L = level();
    hud.innerHTML = `<span class="tape">Week 1 · ${L.shift === 0 ? 'induction' : `shift ${L.shift} · ${esc(L.title)}`}${S.practice ? ' · practice' : ''}</span>${Py.status === 'ready' ? '' : '<span class="tape dim">loading python</span>'}`;
  }

  function render(opts = {}) {
    renderHUD();
    const stagePanel = panel ? (panel === 'script' ? 'script' : 'paper') : null;
    Stage.set({ panel: mode === 'desk' ? stagePanel : panel ? 'paper' : null, next: mode === 'desk' ? nextObject() : null, cards: S && mode === 'desk' ? level().cards('').length : 2, drawerOpen: panel === 'console' });
    if (panel) {
      app.className = 'layer sheet-wrap';
      const closable = !['letter', 'audit', 'endshift'].includes(panel);
      app.innerHTML = `${closable ? `<button class="scrim" data-go="close" aria-label="Close"></button>` : '<div class="scrim"></div>'}
        <div class="sheet ${panel === 'script' ? 'is-crt' : ''}${opts.enter ? ' enter' : ''}"><div class="sheet-inner">${views[panel]()}</div></div>`;
    } else if (mode === 'ident' || mode === 'sound' || mode === 'title') {
      app.className = `layer ${mode === 'title' ? 'title' : 'ident-wrap'}`;
      app.innerHTML = views[mode]();
    } else if (mode === 'end') {
      app.className = 'layer sheet-wrap';
      app.innerHTML = `<div class="scrim"></div><div class="sheet${opts.enter ? ' enter' : ''}"><div class="sheet-inner">${views.end()}</div></div>`;
    } else {
      app.className = 'layer';
      app.innerHTML = '';
    }
    fitWordmark();
    if (opts.after) opts.after();
  }

  function fitWordmark() {
    const img = app.querySelector('.wordmark');
    if (!img) return;
    const k = Math.max(2, Math.min(8, Math.floor((Math.min(app.clientWidth, 480) - 64) / 47)));
    img.style.width = 47 * k + 'px'; img.style.height = 16 * k + 'px';
  }
  addEventListener('resize', fitWordmark);

  // the memo types itself out the first time; a tap finishes it
  let typer = null;
  function typewrite() {
    const els = [...app.querySelectorAll('[data-type]')];
    if (rm() || !els.length) return;
    const texts = els.map((e) => e.textContent);
    els.forEach((e) => (e.textContent = ''));
    let i = 0, c = 0, n = 0;
    const finish = () => { clearInterval(typer); typer = null; els.forEach((e, k) => (e.textContent = texts[k])); };
    app.querySelector('.sheet').addEventListener('click', finish, { once: true });
    typer = setInterval(() => {
      if (i >= els.length) return finish();
      c += 3;
      if (++n % 4 === 0) Sound.key();
      els[i].textContent = texts[i].slice(0, c);
      if (c >= texts[i].length) { i++; c = 0; }
    }, 16);
  }

  function moodFor() {
    if (mode === 'desk' || mode === 'end') { Sound.music('night-shift'); Sound.ambience(mode === 'desk'); }
    else { Sound.music('night-shift-later'); Sound.ambience(false); }
  }

  async function openPanel(name) {
    if (busy) return;
    busy = true;
    hideCoach();
    if (PANEL_OBJECT[name]) await Stage.zoomTo(PANEL_OBJECT[name]);
    const firstMemo = name === 'memo' && !S.read.memo;
    panel = name;
    if (name === 'memo') { S.read.memo = true; Sound.play('paper'); }
    if (name === 'cards') {
      S.read.cards = true;
      level().cards('').forEach((_, i) => Sound.play('cards', { delay: 0.12 + i * 0.11, rate: 0.95 + i * 0.05 }));
    }
    if (name === 'handbook' || name === 'record') Sound.play('paper');
    if (name === 'console') Sound.play('drawer-open');
    render({ enter: true, after: firstMemo ? typewrite : null });
    if (name === 'script') coach('script');
    busy = false;
  }

  async function closePanel() {
    if (busy) return;
    busy = true;
    if (typer) { clearInterval(typer); typer = null; }
    const was = panel;
    if (was === 'console') Sound.play('drawer-close');
    panel = null; back = null;
    render();
    await Stage.zoomOut();
    busy = false;
    if (was === 'memo') coach('afterMemo');
    if (was === 'cards') coach('afterCards');
  }

  function saveEditor() {
    const t = document.getElementById('code'); if (t) S.code = t.value;
    const c = document.getElementById('console'); if (c) consoleCode = c.value;
  }

  // code runs line by line on the monitor while Python works
  async function runScript() {
    const L = level();
    if (S.guess == null || Py.status !== 'ready' || busy) return;
    const code = scriptText();
    if (!code.trim()) return;
    busy = true;
    const lines = code.split('\n');
    const body = document.getElementById('crt-body');
    body.innerHTML = `<pre class="code px running">${lines.map((l, i) => `<span class="line" data-l="${i + 1}">${esc(l) || ' '}</span>`).join('')}</pre><p class="status">Running script.py</p>`;
    Stage.run(Math.max(8, lines.length * 4));
    Sound.lean('run');
    const pending = Py.run(code, L.setup || '');
    for (const el of body.querySelectorAll('.line')) { el.classList.add('on'); Sound.key(); await wait(260); el.classList.remove('on'); el.classList.add('done'); }
    const r = await pending;
    if (r.error && r.error.line) {
      const bad = body.querySelector(`.line[data-l="${r.error.line}"]`);
      if (bad) { bad.classList.add('err'); await wait(420); }
    }
    S.runs++; S.lastGuess = S.guess; S.lastCode = code;
    recordGuess(L, L.guess.options[S.guess].test(r));
    (L.bugs || []).forEach((b) => { if (b.seen(r)) S.seenBugs.add(b.label); });
    lastResult = r;
    S.guess = null;
    const pass = L.check(r).every((x) => x.ok);
    if (pass) { S.passed = true; recordPass(L); }
    save();
    panel = 'audit';
    render({ enter: true });
    Sound.play('stamp', { delay: rm() ? 0 : 0.33 });
    if (r.error) Sound.play('printer', { delay: rm() ? 0.1 : 0.4 });
    await wait(340);
    if (r.error) { Stage.error(); Sound.lean('error'); } else { Stage.shake(); Sound.lean('pass'); }
    busy = false;
    if (pass) coach('audit');
  }

  // ---------- the opening: card, sound choice, title ----------
  async function boot() {
    mode = 'ident'; render();
    const skippable = Settings.seenIdent;
    await new Promise((res) => {
      const done = () => { clearTimeout(tm); app.removeEventListener('click', onTap); res(); };
      const onTap = () => { if (skippable) done(); };
      const tm = setTimeout(done, rm() ? 900 : 2600);
      app.addEventListener('click', onTap);
    });
    Settings.seenIdent = true; Settings.save();
    mode = Settings.chosen ? 'title' : 'sound';
    render();
    moodFor();
  }

  // ---------- the cold open: a letter, the town, the clinic door ----------
  async function coldOpen() {
    const token = ++introToken;
    const live = () => token === introToken;
    busy = true;
    mode = 'coldopen'; panel = null;
    Stage.setScene('letter');
    render(); moodFor();
    await Stage.wake();
    await wait(500); if (!live()) return;
    Sound.play('knock');
    await wait(1100); if (!live()) return;
    Sound.play('paper');
    panel = 'letter';
    busy = false;
    render({ enter: true });
    await new Promise((res) => { letterDone = res; });
    if (!live()) return;
    busy = true;
    panel = null; render();
    Stage.setScene('town');
    Stage.set({ pan: 100 });
    let steps = 0;
    const walk = setInterval(() => Sound.step(steps++), 480);
    await Stage.pan(100, 0, 3600);
    clearInterval(walk);
    if (!live()) return;
    await wait(400);
    await Stage.zoomTo('door');
    Sound.play('door'); Sound.play('gust', { delay: 0.2 });
    await wait(500);
    await Stage.blackout();
    if (!live()) return;
    busy = false;
    finishIntro();
  }
  function skipIntro() {
    introToken++;
    if (letterDone) { letterDone(); letterDone = null; }
    busy = false;
    finishIntro();
  }
  async function finishIntro() {
    Stage.set({ pan: 0 });
    if (!P.done.includes('s0')) P.shift = 0;
    newSession();
    await enterDesk();
  }

  async function enterDesk({ fromTown = false } = {}) {
    busy = true;
    app.innerHTML = '';
    if (fromTown) { await Stage.zoomTo('clinic'); Sound.play('clockin'); await Stage.blackout(); }
    mode = 'desk'; panel = null;
    Stage.setScene('desk');
    Stage.set({ lampOn: true, monitorOn: true, pan: 0 });
    moodFor();
    await Stage.wake();
    busy = false;
    render();
    coach('desk');
  }

  // ---------- actions ----------
  async function act(name) {
    saveEditor();
    const L = P && S && level();
    switch (name) {
      case 'with-sound': Settings.sound = true; Settings.music = true; Settings.chosen = true; Settings.save(); Sound.apply(); Sound.unlock(); mode = 'title'; render(); return moodFor();
      case 'without-sound': Settings.sound = false; Settings.music = false; Settings.chosen = true; Settings.save(); Sound.apply(); mode = 'title'; return render();
      case 'clockin': {
        const v = (document.getElementById('name').value || '').trim();
        if (!v) { document.getElementById('name').focus(); return; }
        P = freshProgress(v); save(); newSession();
        Sound.play('clockin');
        return coldOpen();
      }
      case 'continue':
        if (P.shift >= LEVELS.length) P.shift = LEVELS.length - 1;
        newSession();
        if (LEVELS.every((l) => P.done.includes(l.id))) { mode = 'end'; Stage.setScene('town'); moodFor(); return render({ enter: true }); }
        return enterDesk({ fromTown: true });
      case 'reset':
        if (!resetArmed) { resetArmed = true; return render(); }
        resetArmed = false; P = null;
        try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* nothing saved */ }
        return render();
      case 'walk': if (letterDone) { const d = letterDone; letterDone = null; d(); } return;
      case 'close':
        if (back) { const b = back; back = null; panel = b; return render({ enter: true }); }
        if (mode !== 'desk') { panel = null; return render(); }
        return closePanel();
      case 'hint':
        if (S.hintStep < 3) { S.hintStep++; L.concepts.forEach((c) => bump(P.hints, c)); save(); Stage.look(); Sound.play('chat'); }
        render();
        app.querySelector('.chatlog')?.scrollIntoView({ block: 'nearest', behavior: rm() ? 'auto' : 'smooth' });
        return;
      case 'restore': S.code = L.starter; return render();
      case 'run': return runScript();
      case 'back-to-script': panel = 'script'; return render({ enter: true });
      case 'peek-memo': back = 'script'; panel = 'memo'; Sound.play('paper'); return render({ enter: true });
      case 'peek-cards': back = 'script'; panel = 'cards'; Sound.play('cards'); return render({ enter: true });
      case 'open-record': back = panel; panel = 'record'; Sound.play('paper'); return render({ enter: true });
      case 'close-shift': {
        busy = true;
        panel = null; render();
        await Stage.zoomOut();
        await Stage.shutdown();
        busy = false;
        panel = 'endshift';
        render({ enter: true });
        return coach('endshift');
      }
      case 'clockout': {
        busy = true;
        hideCoach();
        panel = null; render();
        await Stage.blackout();
        if (S.practice) { P.shift = P.returnShift || 1; delete P.returnShift; save(); newSession(); await Stage.wake(); busy = false; return render(); }
        if (P.shift >= LEVELS.length - 1) {
          mode = 'end'; Stage.setScene('town'); await Stage.wake(); busy = false; moodFor();
          return render({ enter: true });
        }
        P.shift++; save(); newSession();
        await Stage.wake();
        busy = false;
        return render();
      }
      case 'console-run':
        if (Py.status !== 'ready') return;
        Stage.typing(10); Sound.key();
        consoleOut = await Py.run(consoleCode);
        return render();
      case 'menu':
        if (busy || panel === 'menu') return;
        menuReturn = panel; panel = 'menu'; Sound.play('paper', { vol: 0.6 });
        return render({ enter: true });
      case 'resume': panel = menuReturn; menuReturn = null; return render({ enter: !!panel });
      case 'replay-intro': panel = null; menuReturn = null; return coldOpen();
      case 'redo-induction':
        panel = null; menuReturn = null;
        if (P.shift !== 0) P.returnShift = P.shift;
        P.shift = 0; newSession(P.returnShift != null); save();
        return enterDesk();
      case 'title':
        hideCoach();
        mode = 'title'; panel = null; back = null; menuReturn = null; Stage.setScene('town'); moodFor(); return render();
      default:
        return null;
    }
  }

  function togglePin(el) {
    const k = el.dataset.flag;
    const i = P.pins.findIndex((p) => p.k === k);
    if (i >= 0) P.pins.splice(i, 1);
    else {
      const L = level();
      P.pins.push({ k, text: el.textContent.trim(), where: el.dataset.where, when: mode === 'coldopen' ? 'before the first night' : `week 1, ${shiftLabel(L)}` });
      Sound.play('pin');
    }
    save();
    app.querySelectorAll(`[data-flag="${k}"]`).forEach((n) => n.classList.toggle('on', i < 0));
  }

  // ---------- input ----------
  app.addEventListener('click', (e) => {
    const f = e.target.closest('.flag');
    if (f && P) { togglePin(f); return; }
    const t = e.target.closest('button, [data-go]');
    if (!t || t.disabled) return;
    if (t.dataset.go === 'ident-skip') return;
    if (t.dataset.go) return act(t.dataset.go);
    if (t.dataset.toggle) {
      const k = t.dataset.toggle; Settings[k] = !Settings[k]; Settings.save(); Sound.apply();
      document.documentElement.classList.toggle('reduce', Settings.reduce);
      if (k === 'sound' || k === 'music') Sound.unlock();
      if (Settings.sound) Sound.play('key1', { silentCaption: true });
      return render();
    }
    if (t.dataset.tab) { drawerTab = t.dataset.tab; Sound.play('paper', { vol: 0.5 }); return render(); }
    if (t.dataset.unpin) { P.pins = P.pins.filter((p) => p.k !== t.dataset.unpin); save(); return render(); }
    if (t.dataset.chip != null) { S.blank = +t.dataset.chip; Stage.typing(4); Sound.key(); return render(); }
    if (t.dataset.in != null) { S.order.push(+t.dataset.in); Stage.typing(4); Sound.key(); return render(); }
    if (t.dataset.out != null) { S.order.splice(+t.dataset.out, 1); Sound.key(); return render(); }
    if (t.dataset.guess != null) { saveEditor(); S.guess = +t.dataset.guess; Sound.key(); return render(); }
    if (t.dataset.sym != null) {
      const ta = document.getElementById('code') || document.getElementById('console');
      if (!ta) return;
      const ins = t.dataset.sym === 'tab' ? '    ' : t.dataset.sym;
      const a = ta.selectionStart, b = ta.selectionEnd;
      ta.value = ta.value.slice(0, a) + ins + ta.value.slice(b);
      ta.selectionStart = ta.selectionEnd = a + ins.length;
      ta.focus(); saveEditor(); Stage.typing(4); Sound.key();
    }
  });
  app.addEventListener('input', (e) => { if (e.target.matches('textarea')) { Stage.typing(5); Sound.key(); } });
  app.addEventListener('keydown', (e) => { if (e.target.id === 'name' && e.key === 'Enter') act('clockin'); });
  hud.addEventListener('click', (e) => { if (e.target.closest('[data-skip]')) skipIntro(); });
  menuBtn.addEventListener('click', () => act('menu'));

  Stage.onTap((obj) => { if (mode === 'desk' && !panel && !busy && OBJECT_PANEL[obj]) openPanel(OBJECT_PANEL[obj]); });

  // the radiator knocks now and then, the way old buildings do
  setInterval(() => { if (mode === 'desk' && !panel && Math.random() < 0.3) Sound.play('radiator'); }, 20000);

  Py.onStatus(() => {
    renderHUD();
    if (mode === 'title') { document.querySelectorAll('.py-status').forEach((el) => { el.outerHTML = pyStatusHTML(); }); return; }
    if (panel === 'script' || panel === 'console') { saveEditor(); render(); }
  });

  document.documentElement.classList.toggle('reduce', Settings.reduce);
  Stage.init(document.getElementById('stage'));
  Stage.setScene('town');
  Sound.preload(['night-shift-later', 'night-shift', 'paper', 'cards', 'stamp', 'key1', 'key2', 'key3', 'key4', 'chat', 'lamp', 'crt-on']);
  Py.start();
  boot();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
