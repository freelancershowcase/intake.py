// intake.py: screens, the shift loop and the clerk competency record.
(function () {
  const app = document.getElementById('app');
  const LEVELS = self.LEVELS;
  const SAVE_KEY = 'intakepy.v1';
  const LEARNED_AT = 3; // a concept counts as learned after correct use in 3 separate shifts

  // ---------- saving ----------
  function freshProgress(name) {
    return {
      name,
      shift: 0,
      done: [],
      concepts: {},
      guesses: { total: 0, right: 0, byConcept: {} },
      hints: {},
      hintFree: [],
      bugs: [],
    };
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return null; }
  }
  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(P)); } catch (e) { /* private mode: progress lasts this visit only */ }
  }

  let P = load();
  let S = null; // the current shift's session
  let screen = 'title';
  let back = 'desk';
  let lastResult = null;
  let resetArmed = false;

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
    S = {
      blank: null,
      order: [],
      code: L.starter || '',
      guess: null,
      hintStep: 0,
      runs: 0,
      seenBugs: new Set(),
      passed: false,
    };
  }

  function scriptText() {
    const L = level();
    if (L.mode === 'blanks') return L.template.replace('{0}', S.blank == null ? '' : L.chips[S.blank]);
    if (L.mode === 'order') return S.order.map((i) => L.lines[i]).join('\n');
    return S.code;
  }

  // Pixel art is only ever shown at whole-number scales. When the column is narrower than the
  // scaled scene, the crop centres on a focus column (in art pixels) so story objects stay in view:
  // the plant on the desk scene, the clinic on the town scene.
  const FOCUS = { 'assets/desk.png': 134, 'assets/town.png': 150 };
  function sceneHTML(src, alt) {
    return `<div class="scene" data-focus="${FOCUS[src] || 120}"><img src="${src}" alt="${esc(alt)}" width="240" height="135"></div>`;
  }
  function fitScenes() {
    document.querySelectorAll('.scene').forEach((box) => {
      const img = box.querySelector('img');
      const w = box.clientWidth;
      const k = Math.max(1, Math.ceil(w / 240));
      const left = Math.round(Math.min(0, Math.max(w - 240 * k, w / 2 - +box.dataset.focus * k)));
      img.style.marginLeft = left + 'px';
      img.style.width = 240 * k + 'px';
      img.style.height = 135 * k + 'px';
      box.style.height = 135 * k + 'px';
    });
    document.querySelectorAll('.wordmark').forEach((img) => {
      const k = Math.max(2, Math.min(8, Math.floor((app.clientWidth - 48) / 47)));
      img.style.width = 47 * k + 'px';
      img.style.height = 16 * k + 'px';
    });
  }
  window.addEventListener('resize', fitScenes);

  function memoLine(part) {
    if (typeof part === 'string') return `<p>${esc(part)}</p>`;
    if (part.code) return `<pre class="code-inline">${esc(part.code)}</pre>`;
    if (part.quote) return `<p class="chat">${esc(part.quote)}</p>`;
    return '';
  }

  function cardHTML(c) {
    const meta = [c.date, c.feeling ? `feeling: ${c.feeling}` : null, c.intensity != null ? `intensity ${c.intensity}` : null]
      .filter(Boolean)
      .map(esc)
      .join(' · ');
    return `<article class="card px card-${c.kind}">
      <header><span class="card-id">${esc(c.id)}</span><span class="card-kind">${esc(kindLabel(c.kind))}</span></header>
      <p class="card-meta">${meta}</p>
      <p class="card-text">${esc(c.text)}</p>
      ${c.note ? `<p class="card-note">${esc(c.note)}</p>` : ''}
    </article>`;
  }
  function kindLabel(k) {
    return { office: 'office', training: 'training', patient: 'memory', processed: 'processed' }[k] || k;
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
    P.guesses.total++;
    if (right) P.guesses.right++;
    L.concepts.forEach((c) => {
      const g = (P.guesses.byConcept[c] = P.guesses.byConcept[c] || { t: 0, r: 0 });
      g.t++;
      if (right) g.r++;
    });
  }

  function recordPass(L) {
    L.concepts.forEach((c) => {
      const list = (P.concepts[c] = P.concepts[c] || []);
      if (!list.includes(L.shift)) list.push(L.shift);
    });
    if (S.hintStep === 0 && !P.hintFree.includes(L.shift)) P.hintFree.push(L.shift);
    (L.bugs || []).forEach((b) => {
      if (S.seenBugs.has(b.label) && !P.bugs.includes(b.label)) P.bugs.push(b.label);
    });
    if (!P.done.includes(L.id)) P.done.push(L.id);
    save();
  }

  // ---------- screens ----------
  const screens = {};

  screens.title = () => {
    const has = P && P.name;
    return `<main class="screen title">
      ${sceneHTML('assets/town.png', 'A small town at dusk. One building, the clinic, has teal windows.')}
      <div class="title-body">
        <img class="wordmark" src="assets/wordmark.png" alt="intake.py" width="47" height="16">
        <p class="tagline">Some memories need a second draft.</p>
        ${has
          ? `<button class="btn primary px" data-go="continue">Continue as ${esc(P.name)}</button>
             <button class="btn quiet px" data-go="reset">${resetArmed ? 'Tap again to erase your record' : 'Start over'}</button>`
          : `<label class="field"><span>Name for your badge</span>
               <input id="name" class="px" maxlength="24" autocomplete="off" autocapitalize="words" spellcheck="false"></label>
             <button class="btn primary px" data-go="clockin">Clock in</button>`}
        ${pyStatusHTML()}
      </div>
    </main>`;
  };

  screens.desk = () => {
    const L = level();
    return `<main class="screen">
      ${sceneHTML('assets/desk.png', 'Your desk at the clinic: a monitor, a lamp, a small plant.')}
      <section class="pad">
        <p class="kicker">Week 1 · Shift ${L.shift}</p>
        <h1>${esc(L.title)}</h1>
        <div class="memo px">
          <p class="memo-from">Memo · intake supervisor</p>
          ${L.memo.map(memoLine).join('')}
        </div>
        <button class="btn primary px" data-go="cards">Read today's cards</button>
        <button class="btn px" data-go="script">Open the script</button>
        <div class="row">
          <button class="btn small px" data-go="handbook">Handbook</button>
          <button class="btn small px" data-go="record">Record</button>
          <button class="btn small px" data-go="console">Drawer</button>
        </div>
      </section>
    </main>`;
  };

  screens.cards = () => {
    const L = level();
    const cards = L.cards(misspell(P.name));
    return `<main class="screen">
      <section class="pad">
        <p class="kicker">Shift ${L.shift} · today's batch</p>
        <h1>${cards.length === 1 ? '1 card' : cards.length + ' cards'}</h1>
        ${cards.map(cardHTML).join('')}
        <button class="btn primary px" data-go="script">Open the script</button>
        <button class="btn quiet px" data-go="desk">Back to the desk</button>
      </section>
    </main>`;
  };

  function blanksHTML(L) {
    const parts = L.template.split('{0}');
    const filled = S.blank == null
      ? '<span class="slot empty">     </span>'
      : `<span class="slot">${esc(L.chips[S.blank])}</span>`;
    return `<pre class="code px">${esc(parts[0])}${filled}${esc(parts[1])}</pre>
      <p class="label">Strips</p>
      <div class="chips">${L.chips.map((c, i) => `<button class="chip px${S.blank === i ? ' on' : ''}" data-chip="${i}">${esc(c)}</button>`).join('')}</div>`;
  }

  function orderHTML(L) {
    const used = new Set(S.order);
    return `<p class="label">Your script</p>
      <div class="code px strips">${S.order.length
        ? S.order.map((i, n) => `<button class="strip on" data-out="${n}"><span class="ln">${n + 1}</span>${esc(L.lines[i])}</button>`).join('')
        : '<p class="empty-note">Empty. Tap a strip below to add it.</p>'}</div>
      <p class="label">Strips</p>
      <div class="strips pool">${L.lines.map((t, i) => used.has(i) ? '' : `<button class="strip px" data-in="${i}">${esc(t)}</button>`).join('')}</div>`;
  }

  const SYMBOLS = ['"', '(', ')', '.', '=', '_', ',', '#', ':', '[', ']'];
  function editorHTML() {
    return `<textarea id="code" class="code px" rows="7" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">${esc(S.code)}</textarea>
      <div class="symbols">${SYMBOLS.map((s) => `<button class="sym px" data-sym="${esc(s)}">${esc(s)}</button>`).join('')}<button class="sym wide px" data-sym="tab">indent</button></div>
      <button class="btn small quiet px" data-go="restore">Restore the starter script</button>`;
  }

  function hintHTML(L) {
    if (!S.hintStep) return '';
    const shown = L.hints.slice(0, S.hintStep);
    return `<div class="chatlog px"><p class="memo-from">Rana · desk 4</p>${shown
      .map((h, i) => (i === 2 ? `<pre class="code-inline">${esc(h)}</pre>` : `<p class="chat">${esc(h)}</p>`))
      .join('')}</div>`;
  }

  screens.script = () => {
    const L = level();
    const body = L.mode === 'blanks' ? blanksHTML(L) : L.mode === 'order' ? orderHTML(L) : editorHTML();
    const canRun = S.guess != null && Py.status === 'ready';
    return `<main class="screen">
      <section class="pad">
        <p class="kicker">Shift ${L.shift} · script</p>
        <h1>${esc(L.title)}</h1>
        ${body}
        ${hintHTML(L)}
        <p class="label">${esc(L.guess.question)}</p>
        <div class="guesses">${L.guess.options
          .map((o, i) => `<button class="guess px${S.guess === i ? ' on' : ''}" data-guess="${i}">${esc(o.text)}</button>`)
          .join('')}</div>
        ${pyStatusHTML()}
        <button class="btn primary px" data-go="run" ${canRun ? '' : 'disabled'}>${S.guess == null ? 'Stamp a guess to run' : 'Run the script'}</button>
        <div class="row">
          <button class="btn small px" data-go="hint" ${S.hintStep >= 3 ? 'disabled' : ''}>Ask Rana</button>
          <button class="btn small px" data-go="handbook">Handbook</button>
          <button class="btn small px" data-go="cards">Cards</button>
        </div>
      </section>
    </main>`;
  };

  screens.audit = () => {
    const L = level();
    const r = lastResult;
    const rows = L.check(r);
    const pass = rows.every((x) => x.ok);
    const guessRight = L.guess.options[S.lastGuess].test(r);
    const e = r.error;
    return `<main class="screen">
      <section class="pad">
        <p class="kicker">Shift ${L.shift} · audit ${S.runs}</p>
        <div class="stamp ${pass ? 'ok' : 'no'}">${pass ? 'Approved' : 'Returned'}</div>
        <table class="diff px">
          <thead><tr><th></th><th>Expected</th><th>Actual</th></tr></thead>
          <tbody>${rows.map((x) => `<tr><th>${esc(x.label)}</th><td>${esc(x.expected)}</td><td class="${x.ok ? '' : 'bad'}">${esc(x.actual)}</td></tr>
            ${x.why && !x.ok ? `<tr><td colspan="3" class="why">${esc(x.why)}</td></tr>` : ''}`).join('')}</tbody>
        </table>
        <p class="guess-result">Your guess: <code>${esc(L.guess.options[S.lastGuess].text.replace(/\.$/, ''))}</code>. ${guessRight ? 'It matched.' : 'It did not match.'}</p>
        ${e ? `<div class="incident px">
            <p class="memo-from">Incident form · carbon copy</p>
            <dl><dt>Type</dt><dd>${esc(e.type)}</dd><dt>Message</dt><dd>${esc(e.message)}</dd><dt>Line</dt><dd>${e.line == null ? 'not given' : esc(e.line)}</dd></dl>
            ${L.errorHints[e.type] ? `<p class="memo-from">Rana · desk 4</p><p class="chat">${esc(L.errorHints[e.type])}</p>` : ''}
          </div>` : ''}
        ${pass ? `<div class="memo px"><p class="memo-from">Audit note</p><p>${esc(L.passNote(r, S.lastCode))}</p></div>` : ''}
        ${pass
          ? `<button class="btn primary px" data-go="endshift">Close the shift</button>`
          : `<button class="btn primary px" data-go="script">Back to the script</button>`}
      </section>
    </main>`;
  };

  screens.endshift = () => {
    const L = level();
    const after = L.afterCards ? L.afterCards() : [];
    const parts = L.endNote.map((p) => (p.cards ? after.map(cardHTML).join('') : memoLine(p))).join('');
    const isLast = P.shift >= LEVELS.length - 1;
    return `<main class="screen">
      ${sceneHTML('assets/desk.png', 'Your desk at the end of the shift.')}
      <section class="pad">
        <p class="kicker">Week 1 · Shift ${L.shift}</p>
        <h1>End of shift</h1>
        <div class="endnote">${parts}</div>
        <button class="btn primary px" data-go="${isLast ? 'slice-end' : 'next'}">Clock out</button>
        <button class="btn quiet px" data-go="record">Open your record</button>
      </section>
    </main>`;
  };

  screens.record = () => {
    const names = [];
    LEVELS.forEach((L) => L.concepts.forEach((c) => { if (!names.includes(c)) names.push(c); }));
    const pct = (g) => (g && g.t ? Math.round((100 * g.r) / g.t) + '%' : 'no guesses yet');
    const rows = names.map((c) => {
      const n = (P.concepts[c] || []).length;
      const status = n >= LEARNED_AT ? 'learned' : n ? 'in progress' : 'not started';
      const marks = Array.from({ length: LEARNED_AT }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
      return `<tr><th><code>${esc(c)}</code></th><td><span class="marks">${marks}</span> ${esc(status)}</td><td>${esc(pct(P.guesses.byConcept[c]))}</td><td>${P.hints[c] || 0}</td></tr>`;
    }).join('');
    return `<main class="screen">
      <section class="pad">
        <p class="kicker">Personnel · desk 9</p>
        <h1>Clerk competency record</h1>
        <p class="sub">Clerk: ${esc(P.name)}. Shifts closed: ${P.done.length}. A procedure is marked learned after correct use in ${LEARNED_AT} separate shifts.</p>
        <table class="record px">
          <thead><tr><th>Procedure</th><th>Shifts</th><th>Guesses</th><th>Hints</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <dl class="facts px">
          <dt>Guess accuracy</dt><dd>${P.guesses.total ? `${P.guesses.right} of ${P.guesses.total}` : 'no guesses yet'}</dd>
          <dt>Shifts closed without hints</dt><dd>${P.hintFree.length ? P.hintFree.map((s) => 'shift ' + s).join(', ') : 'none yet'}</dd>
          <dt>Bugs found and fixed</dt><dd>${P.bugs.length ? P.bugs.map(esc).join(', ') : 'none yet'}</dd>
        </dl>
        <button class="btn primary px" data-go="back">Back</button>
      </section>
    </main>`;
  };

  screens.handbook = () => {
    const pages = LEVELS.slice(0, P.shift + 1).map((L, i) => L.handbook && `<article class="page px">
        <p class="memo-from">Employee handbook · page ${i + 1}</p>
        <h2>${esc(L.handbook.title)}</h2>
        ${L.handbook.body.map((b) => `<p>${esc(b)}</p>`).join('')}
        <pre class="code-inline">${esc(L.handbook.example)}</pre>
      </article>`).reverse().join('');
    return `<main class="screen">
      <section class="pad">
        <p class="kicker">Employee handbook</p>
        <h1>Approved procedures</h1>
        <p class="sub">Try any example in the drawer console.</p>
        ${pages}
        <button class="btn primary px" data-go="back">Back</button>
      </section>
    </main>`;
  };

  let consoleCode = 'print("testing")';
  let consoleOut = null;
  screens.console = () => `<main class="screen">
      <section class="pad">
        <p class="kicker">Desk drawer</p>
        <h1>Scratch console</h1>
        <p class="sub">Nothing typed here touches a patient file. Nothing here is audited.</p>
        <textarea id="console" class="code px" rows="7" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">${esc(consoleCode)}</textarea>
        <div class="symbols">${SYMBOLS.map((s) => `<button class="sym px" data-sym="${esc(s)}">${esc(s)}</button>`).join('')}<button class="sym wide px" data-sym="tab">indent</button></div>
        ${pyStatusHTML()}
        <button class="btn primary px" data-go="console-run" ${Py.status === 'ready' ? '' : 'disabled'}>Run</button>
        ${consoleOut ? `<pre class="output px">${esc(consoleOut.stdout || '')}${consoleOut.error ? `${consoleOut.stdout ? '\n' : ''}${consoleOut.error.type}: ${consoleOut.error.message}${consoleOut.error.line ? ` (line ${consoleOut.error.line})` : ''}` : ''}${!consoleOut.stdout && !consoleOut.error ? '(no output)' : ''}</pre>` : ''}
        <button class="btn quiet px" data-go="back">Close the drawer</button>
      </section>
    </main>`;

  screens['slice-end'] = () => `<main class="screen">
      ${sceneHTML('assets/town.png', 'The town at night. The clinic windows are still lit.')}
      <section class="pad">
        <p class="kicker">intake.py · first playable</p>
        <h1>Thursday ends here</h1>
        <p>Shift 5, Friday, is the next thing being built. Your record is saved on this device and carries over.</p>
        <button class="btn primary px" data-go="record">Open your record</button>
        <button class="btn quiet px" data-go="title">Back to the title</button>
      </section>
    </main>`;

  // ---------- render and actions ----------
  function render() {
    app.innerHTML = screens[screen]();
    fitScenes();
    window.scrollTo(0, 0);
  }

  function go(to) {
    if (['record', 'handbook', 'console'].includes(to) && !['record', 'handbook', 'console'].includes(screen)) back = screen;
    screen = to;
    render();
  }

  function saveEditor() {
    const t = document.getElementById('code');
    if (t) S.code = t.value;
    const c = document.getElementById('console');
    if (c) consoleCode = c.value;
  }

  async function act(name) {
    saveEditor();
    const L = P && level();
    switch (name) {
      case 'clockin': {
        const v = (document.getElementById('name').value || '').trim();
        if (!v) { document.getElementById('name').focus(); return; }
        P = freshProgress(v);
        save();
        newSession();
        return go('desk');
      }
      case 'continue':
        if (P.shift >= LEVELS.length) P.shift = LEVELS.length - 1;
        newSession();
        return go(P.done.length >= LEVELS.length ? 'slice-end' : 'desk');
      case 'reset':
        if (!resetArmed) { resetArmed = true; return render(); }
        resetArmed = false;
        P = null;
        try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* nothing saved */ }
        return go('title');
      case 'hint':
        if (S.hintStep < 3) {
          S.hintStep++;
          L.concepts.forEach((c) => bump(P.hints, c));
          save();
        }
        return render();
      case 'restore':
        S.code = L.starter;
        return render();
      case 'run': {
        if (S.guess == null || Py.status !== 'ready') return;
        const code = scriptText();
        if (!code.trim()) return;
        const btn = app.querySelector('[data-go="run"]');
        if (btn) { btn.disabled = true; btn.textContent = 'Running'; }
        const r = await Py.run(code, L.setup || '');
        S.runs++;
        S.lastGuess = S.guess;
        S.lastCode = code;
        recordGuess(L, L.guess.options[S.guess].test(r));
        (L.bugs || []).forEach((b) => { if (b.seen(r)) S.seenBugs.add(b.label); });
        lastResult = r;
        S.guess = null; // a fresh guess before every run
        if (L.check(r).every((x) => x.ok)) { S.passed = true; recordPass(L); }
        save();
        return go('audit');
      }
      case 'next':
        P.shift = Math.min(P.shift + 1, LEVELS.length - 1);
        save();
        newSession();
        return go('desk');
      case 'console-run': {
        if (Py.status !== 'ready') return;
        consoleOut = await Py.run(consoleCode);
        return render();
      }
      case 'back':
        return go(back);
      default:
        return go(name);
    }
  }

  app.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t || t.disabled) return;
    if (t.dataset.go) return act(t.dataset.go);
    if (t.dataset.chip != null) { S.blank = +t.dataset.chip; return render(); }
    if (t.dataset.in != null) { S.order.push(+t.dataset.in); return render(); }
    if (t.dataset.out != null) { S.order.splice(+t.dataset.out, 1); return render(); }
    if (t.dataset.guess != null) { saveEditor(); S.guess = +t.dataset.guess; return render(); }
    if (t.dataset.sym != null) {
      const ta = document.getElementById('code') || document.getElementById('console');
      if (!ta) return;
      const ins = t.dataset.sym === 'tab' ? '    ' : t.dataset.sym;
      const a = ta.selectionStart, b = ta.selectionEnd;
      ta.value = ta.value.slice(0, a) + ins + ta.value.slice(b);
      ta.selectionStart = ta.selectionEnd = a + ins.length;
      ta.focus();
      saveEditor();
    }
  });

  app.addEventListener('keydown', (e) => {
    if (e.target.id === 'name' && e.key === 'Enter') act('clockin');
  });

  Py.onStatus(() => {
    if (screen === 'title') {
      // keep whatever is typed in the name field; only refresh the status line
      document.querySelectorAll('.py-status').forEach((el) => { el.outerHTML = pyStatusHTML(); });
      return;
    }
    if (['script', 'console'].includes(screen)) {
      saveEditor();
      render();
    }
  });

  Py.start();
  render();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
