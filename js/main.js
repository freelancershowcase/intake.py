// intake.py: the shift loop, played inside the room. Tapping an object on the desk zooms in on it
// and slides its paper up over the dimmed room. The clerk competency record is unchanged.
(function () {
  const app = document.getElementById('app');
  const hud = document.getElementById('hud');
  const LEVELS = self.LEVELS;
  const SAVE_KEY = 'intakepy.v1';
  const LEARNED_AT = 3;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));

  // ---------- saving ----------
  function freshProgress(name) {
    return { name, shift: 0, done: [], concepts: {}, guesses: { total: 0, right: 0, byConcept: {} }, hints: {}, hintFree: [], bugs: [] };
  }
  function load() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(P)); } catch (e) { /* private mode */ } }

  let P = load();
  let S = null;
  let mode = 'title';     // title | desk | end
  let panel = null;       // memo | cards | script | audit | endshift | handbook | record | console
  let back = null;        // the panel to return to from record or handbook
  let lastResult = null;
  let resetArmed = false;
  let busy = false;

  const OBJECT_PANEL = { memo: 'memo', tray: 'cards', monitor: 'script', handbook: 'handbook', record: 'record', drawer: 'console' };
  const PANEL_OBJECT = { memo: 'memo', cards: 'tray', script: 'monitor', handbook: 'handbook', record: 'record', console: 'drawer' };

  // ---------- helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const level = () => LEVELS[P.shift];
  function misspell(name) {
    const n = name.trim();
    if (n.length < 3) return n + 'h';
    return n[0] + n[2] + n[1] + n.slice(3);
  }
  function newSession() {
    const L = level();
    S = { blank: null, order: [], code: L.starter || '', guess: null, hintStep: 0, runs: 0, seenBugs: new Set(), passed: false, read: { memo: false, cards: false } };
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
  function memoLine(part) {
    if (typeof part === 'string') return `<p data-type>${esc(part)}</p>`;
    if (part.code) return `<pre class="code-inline">${esc(part.code)}</pre>`;
    if (part.quote) return `<p class="chat">${esc(part.quote)}</p>`;
    return '';
  }
  function cardHTML(c, i = 0, deal = false) {
    const meta = [c.date, c.feeling ? `feeling: ${c.feeling}` : null, c.intensity != null ? `intensity ${c.intensity}` : null].filter(Boolean).map(esc).join(' · ');
    const kind = { office: 'office', training: 'training', patient: 'memory', processed: 'processed' }[c.kind] || c.kind;
    return `<article class="card px card-${c.kind}${deal ? ' deal' : ''}" style="--i:${i}">
      <header><span class="card-id">${esc(c.id)}</span><span class="card-kind">${esc(kind)}</span></header>
      <p class="card-meta">${meta}</p><p class="card-text">${esc(c.text)}</p>
      ${c.note ? `<p class="card-note">${esc(c.note)}</p>` : ''}</article>`;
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
    if (S.hintStep === 0 && !P.hintFree.includes(L.shift)) P.hintFree.push(L.shift);
    (L.bugs || []).forEach((b) => { if (S.seenBugs.has(b.label) && !P.bugs.includes(b.label)) P.bugs.push(b.label); });
    if (!P.done.includes(L.id)) P.done.push(L.id);
    save();
  }

  // ---------- panels ----------
  const views = {};
  const backBtn = (label = 'Back to the desk') => `<button class="btn quiet px" data-go="close">${label}</button>`;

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
      </div>`;
  };

  views.memo = () => {
    const L = level();
    return `<p class="memo-label">Memo · intake supervisor</p><div class="memo px">${L.memo.map(memoLine).join('')}</div>${backBtn(back ? 'Back to the screen' : 'Back to the desk')}`;
  };

  views.cards = () => {
    const cards = level().cards(misspell(P.name));
    return `<p class="memo-label">Today's batch · ${cards.length === 1 ? '1 card' : cards.length + ' cards'}</p>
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
    return `<div class="crt px"><p class="crt-bar">script.py · shift ${L.shift}</p>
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
    return `<p class="memo-label">Audit ${S.runs} · shift ${L.shift}</p>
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
    const parts = L.endNote.map((p) => (p.cards ? after.map((c) => cardHTML(c)).join('') : memoLine(p))).join('');
    return `<p class="memo-label">Week 1 · shift ${L.shift} · end of shift</p>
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
    return `<p class="memo-label">Personnel · desk 9 · clerk competency record</p>
      <p class="sub">Clerk: ${esc(P.name)}. Shifts closed: ${P.done.length}. A procedure is marked learned after correct use in ${LEARNED_AT} separate shifts.</p>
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

  let consoleCode = 'print("testing")';
  let consoleOut = null;
  views.console = () => `<p class="memo-label">Desk drawer · scratch console</p>
      <p class="sub">Nothing typed here touches a patient file. Nothing here is audited.</p>
      <textarea id="console" class="code px" rows="6" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">${esc(consoleCode)}</textarea>
      ${symbolsHTML()}${pyStatusHTML()}
      <button class="btn primary px" data-go="console-run" ${Py.status === 'ready' ? '' : 'disabled'}>Run</button>
      ${consoleOut ? `<pre class="output px">${esc(consoleOut.stdout || '')}${consoleOut.error ? esc(`${consoleOut.stdout ? '\n' : ''}${consoleOut.error.type}: ${consoleOut.error.message}${consoleOut.error.line ? ` (line ${consoleOut.error.line})` : ''}`) : ''}${!consoleOut.stdout && !consoleOut.error ? '(no output)' : ''}</pre>` : ''}
      ${backBtn('Close the drawer')}`;

  views.end = () => `<p class="memo-label">intake.py · first playable</p>
      <div class="memo px"><p>Thursday ends here. Shift 5, Friday, is the next thing being built.</p><p>Your record is saved on this device and carries over.</p></div>
      <button class="btn primary px" data-go="open-record">Open your record</button>
      <button class="btn quiet px" data-go="title">Back to the title</button>`;

  // ---------- render ----------
  function renderHUD() {
    if (mode !== 'desk') { hud.innerHTML = ''; return; }
    const L = level();
    hud.innerHTML = `<span class="tape">Week 1 · shift ${L.shift} · ${esc(L.title)}</span>${Py.status === 'ready' ? '' : '<span class="tape dim">loading python</span>'}`;
  }

  function render(opts = {}) {
    renderHUD();
    const stagePanel = panel ? (panel === 'script' ? 'script' : 'paper') : null;
    Stage.set({ panel: stagePanel, next: mode === 'desk' ? nextObject() : null, cards: S ? level().cards('').length : 2, drawerOpen: panel === 'console' });
    if (mode === 'title') {
      app.className = 'layer title';
      app.innerHTML = views.title();
    } else if (mode === 'end' && !panel) {
      app.className = 'layer sheet-wrap';
      app.innerHTML = `<div class="sheet${opts.enter ? ' enter' : ''}"><div class="sheet-inner">${views.end()}</div></div>`;
    } else if (panel) {
      app.className = 'layer sheet-wrap';
      app.innerHTML = `<button class="scrim" data-go="close" aria-label="Back to the desk"></button>
        <div class="sheet ${panel === 'script' ? 'is-crt' : ''}${opts.enter ? ' enter' : ''}"><div class="sheet-inner">${views[panel]()}</div></div>`;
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

  // the memo types itself out the first time you read it; a tap finishes it
  let typer = null;
  function typewrite() {
    const els = [...app.querySelectorAll('[data-type]')];
    if (reduce || !els.length) return;
    const texts = els.map((e) => e.textContent);
    els.forEach((e) => (e.textContent = ''));
    let i = 0, c = 0;
    const finish = () => { clearInterval(typer); typer = null; els.forEach((e, k) => (e.textContent = texts[k])); };
    app.querySelector('.sheet').addEventListener('click', finish, { once: true });
    typer = setInterval(() => {
      if (i >= els.length) return finish();
      c += 3;
      els[i].textContent = texts[i].slice(0, c);
      if (c >= texts[i].length) { i++; c = 0; }
    }, 16);
  }

  async function openPanel(name) {
    if (busy) return;
    busy = true;
    if (PANEL_OBJECT[name]) await Stage.zoomTo(PANEL_OBJECT[name]);
    const firstMemo = name === 'memo' && !S.read.memo;
    panel = name;
    if (name === 'memo') S.read.memo = true;
    if (name === 'cards') S.read.cards = true;
    render({ enter: true, after: firstMemo ? typewrite : null });
    busy = false;
  }

  async function closePanel() {
    if (busy) return;
    busy = true;
    if (typer) { clearInterval(typer); typer = null; }
    panel = null; back = null;
    render();
    await Stage.zoomOut();
    busy = false;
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
    const pending = Py.run(code, L.setup || '');
    for (const el of body.querySelectorAll('.line')) { el.classList.add('on'); await wait(260); el.classList.remove('on'); el.classList.add('done'); }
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
    if (L.check(r).every((x) => x.ok)) { S.passed = true; recordPass(L); }
    save();
    panel = 'audit';
    render({ enter: true });
    await wait(200);
    if (r.error) Stage.error(); else Stage.shake();
    busy = false;
  }

  async function act(name) {
    saveEditor();
    const L = P && S && level();
    switch (name) {
      case 'clockin': {
        const v = (document.getElementById('name').value || '').trim();
        if (!v) { document.getElementById('name').focus(); return; }
        P = freshProgress(v); save(); newSession();
        return enterClinic();
      }
      case 'continue':
        if (P.shift >= LEVELS.length) P.shift = LEVELS.length - 1;
        newSession();
        if (P.done.length >= LEVELS.length) { mode = 'end'; return render({ enter: true }); }
        return enterClinic();
      case 'reset':
        if (!resetArmed) { resetArmed = true; return render(); }
        resetArmed = false; P = null;
        try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* nothing saved */ }
        return render();
      case 'close':
        if (back) { const b = back; back = null; panel = b; return render({ enter: true }); }
        if (mode === 'end') { panel = null; return render({ enter: true }); }
        return closePanel();
      case 'hint':
        if (S.hintStep < 3) { S.hintStep++; L.concepts.forEach((c) => bump(P.hints, c)); save(); Stage.look(); }
        render();
        app.querySelector('.chatlog')?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
        return;
      case 'restore': S.code = L.starter; return render();
      case 'run': return runScript();
      case 'back-to-script': panel = 'script'; return render({ enter: true });
      case 'peek-memo': back = 'script'; panel = 'memo'; return render({ enter: true });
      case 'peek-cards': back = 'script'; panel = 'cards'; return render({ enter: true });
      case 'open-record': back = panel; panel = 'record'; return render({ enter: true });
      case 'close-shift': {
        busy = true;
        panel = null; render();
        await Stage.zoomOut();
        await Stage.shutdown();
        busy = false;
        panel = 'endshift';
        return render({ enter: true });
      }
      case 'clockout': {
        busy = true;
        panel = null; render();
        await Stage.blackout();
        if (P.shift >= LEVELS.length - 1) {
          mode = 'end'; Stage.setScene('town'); await Stage.wake(); busy = false;
          return render({ enter: true });
        }
        P.shift++; save(); newSession();
        await Stage.wake();
        busy = false;
        return render();
      }
      case 'console-run':
        if (Py.status !== 'ready') return;
        Stage.typing(10);
        consoleOut = await Py.run(consoleCode);
        return render();
      case 'title':
        mode = 'title'; panel = null; back = null; Stage.setScene('town'); return render();
      default:
        return null;
    }
  }

  async function enterClinic() {
    busy = true;
    app.innerHTML = '';
    await Stage.zoomTo('clinic');
    await Stage.blackout();
    mode = 'desk'; panel = null;
    Stage.setScene('desk');
    Stage.set({ lampOn: true, monitorOn: true });
    await Stage.wake();
    busy = false;
    render();
  }

  // ---------- input ----------
  app.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t || t.disabled) return;
    if (t.dataset.go) return act(t.dataset.go);
    if (t.dataset.chip != null) { S.blank = +t.dataset.chip; Stage.typing(4); return render(); }
    if (t.dataset.in != null) { S.order.push(+t.dataset.in); Stage.typing(4); return render(); }
    if (t.dataset.out != null) { S.order.splice(+t.dataset.out, 1); return render(); }
    if (t.dataset.guess != null) { saveEditor(); S.guess = +t.dataset.guess; return render(); }
    if (t.dataset.sym != null) {
      const ta = document.getElementById('code') || document.getElementById('console');
      if (!ta) return;
      const ins = t.dataset.sym === 'tab' ? '    ' : t.dataset.sym;
      const a = ta.selectionStart, b = ta.selectionEnd;
      ta.value = ta.value.slice(0, a) + ins + ta.value.slice(b);
      ta.selectionStart = ta.selectionEnd = a + ins.length;
      ta.focus(); saveEditor(); Stage.typing(4);
    }
  });
  app.addEventListener('input', (e) => { if (e.target.matches('textarea')) Stage.typing(5); });
  app.addEventListener('keydown', (e) => { if (e.target.id === 'name' && e.key === 'Enter') act('clockin'); });

  Stage.onTap((obj) => { if (mode === 'desk' && !panel && OBJECT_PANEL[obj]) openPanel(OBJECT_PANEL[obj]); });

  Py.onStatus(() => {
    renderHUD();
    if (mode === 'title') { document.querySelectorAll('.py-status').forEach((el) => { el.outerHTML = pyStatusHTML(); }); return; }
    if (panel === 'script' || panel === 'console') { saveEditor(); render(); }
  });

  Stage.init(document.getElementById('stage'));
  Stage.setScene('town');
  Py.start();
  render();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
