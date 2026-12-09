// Runs every week 1 answer (right and wrong) through real Python and checks the audit.
// Usage: node tests/check-levels.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPyodide } from '../vendor/pyodide/pyodide.mjs';

const ctx = { self: {} };
vm.runInNewContext(readFileSync(new URL('../js/levels.js', import.meta.url), 'utf8'), ctx);
const L = Object.fromEntries(ctx.self.LEVELS.map((l) => [l.id, l]));
const py = await loadPyodide();
py.runPython(readFileSync(new URL('../js/harness.py', import.meta.url), 'utf8'));
const run = (code, setup = '') => JSON.parse(py.globals.get('run_player_code')(code, setup, py.toPy([])));

let fails = 0;
function expect(id, code, { pass, guess, bug, error }) {
  const lv = L[id];
  const r = run(code, lv.setup || '');
  const ok = lv.check(r).every((x) => x.ok);
  const g = lv.guess.options.findIndex((o) => o.test(r));
  const problems = [];
  if (ok !== pass) problems.push(`pass ${ok}, wanted ${pass}`);
  if (guess !== undefined && g !== guess) problems.push(`guess ${g}, wanted ${guess}`);
  if (error && (!r.error || r.error.type !== error)) problems.push(`error ${r.error && r.error.type}, wanted ${error}`);
  if (bug !== undefined && (lv.bugs || []).some((b) => b.seen(r)) !== bug) problems.push('bug detection');
  if (r.error && !error) problems.push(`unexpected ${r.error.type}: ${r.error.message}`);
  fails += problems.length ? 1 : 0;
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${id} ${JSON.stringify(code).slice(0, 60)} -> ${JSON.stringify(r.stdout)}${r.error ? ' ' + r.error.type : ''} ${problems.join('; ')}`);
}

const blank = (id, i) => L[id].template.replace('{0}', L[id].chips[i]);
const order = (id, idx) => idx.map((i) => L[id].lines[i]).join('\n');

expect('s0', blank('s0', 0), { pass: true, guess: 0 });
expect('s0', blank('s0', 1), { pass: true, guess: 1 });
expect('s0', L.s0.hints[2], { pass: true, guess: 0 });
expect('s1', blank('s1', 0), { pass: true, guess: 0 });
expect('s1', blank('s1', 1), { pass: true, guess: 0 });
expect('s1', blank('s1', 2), { pass: false, guess: 2, error: 'SyntaxError' });
// s2 lines: 0 print(patient,...) 1 intensity=8 2 print(Patient,...) 3 patient=...
expect('s2', order('s2', [3, 1, 0]), { pass: true, guess: 0 });
expect('s2', order('s2', [1, 3, 0]), { pass: true, guess: 0 });
expect('s2', order('s2', [3, 1, 2]), { pass: false, guess: 2, error: 'NameError' });
expect('s2', order('s2', [0, 3, 1]), { pass: false, guess: 2, error: 'NameError' });
expect('s3', blank('s3', 0), { pass: false, guess: 1 });
expect('s3', blank('s3', 1), { pass: true, guess: 0 });
expect('s3', blank('s3', 2), { pass: false, guess: 2 });
expect('s3', blank('s3', 3), { pass: false, guess: 3 });
expect('s4', L.s4.starter, { pass: false, guess: 1, bug: true });
expect('s4', L.s4.hints[2], { pass: true, guess: 0, bug: false });
expect('s4', 'print(card_b.replace("divorced", "separated"))', { pass: true, guess: 0 });
expect('s4', 'print(card_b.replace("divorced", "separated")', { pass: false, guess: 3, error: 'SyntaxError' });
expect('s4', 'print(cardb)', { pass: false, guess: 3, error: 'NameError' });
expect('s4', 'print(card_b.replase("a","b"))', { pass: false, guess: 3, error: 'AttributeError' });
// hint 3 of each level must solve it
for (const id of ['s1', 's2', 's3']) expect(id, L[id].hints[2], { pass: true, guess: 0 });
// handbook examples must run cleanly
for (const lv of Object.values(L)) {
  const r = run(lv.handbook.example);
  console.log(`${r.error ? 'FAIL' : 'ok  '} handbook ${lv.id} -> ${JSON.stringify(r.stdout)}`);
  if (r.error) fails++;
}
console.log(fails ? `${fails} failing` : 'all checks pass');
process.exit(fails ? 1 : 0);
