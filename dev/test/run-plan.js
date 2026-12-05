// Pull / Push: one-time switch from both older data shapes, alternation, GitHub sync order, checklist, deload.
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<link[^>]*>/g, '').replace(/<script src="[^"]*"><\/script>/g, '');
const lib = fs.readFileSync(path.join(root, 'lib.js'), 'utf8');

const fail = [];
const ok = (c, msg) => { if (!c) { fail.push(msg); console.log('FAIL', msg); } else console.log('ok  ', msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sets = (n, kg, reps) => Array.from({ length: n }, () => ({ kg, reps, repsMax: reps, secs: 0 }));
const done = (n, kg, reps) => Array.from({ length: n }, () => ({ kg, reps, tMin: 6, tMax: 8, secs: 0, status: 'done' }));

function oldData(since) {
  return {
    exercises: { 'bench-press': { name: 'Barbell Bench Press', muscle: 'Chest', note: 'keep me' }, 'hip-thrust-machine': { name: 'Hip Thrust Machine', muscle: 'Glutes' }, 'hanging-knee-raise': { name: 'Hanging Knee Raise', muscle: 'Core' } },
    routines: {
      a: { name: '1 Push', order: 1, items: [{ exId: 'bench-press', mode: 'reps', sets: sets(3, 40, 6) }] },
      b: { name: '2 Pull', order: 2, items: [{ exId: 'hanging-knee-raise', mode: 'reps', sets: sets(3, 0, 8) }] },
      c: { name: '3 Mix', order: 3, items: [{ exId: 'hip-thrust-machine', mode: 'reps', sets: sets(3, 60, 8) }] },
      z: { name: 'Holiday', order: 4, items: [] },
    },
    sessions: { s1: { routineId: 'c', routineName: '3 Mix', startedAt: since - 9e8, finishedAt: since - 9e8 + 1000, idx: 0, items: [{ exId: 'hip-thrust-machine', name: 'Hip Thrust Machine', muscle: 'Glutes', mode: 'reps', sets: done(3, 60, 8) }] } },
    settings: { main: { weight: 70, sound: false } },
  };
}

// now = fake "today" so weekdays are predictable
async function boot(now, store, opts = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e.detail || e.message)));
  vc.on('error', (e) => errors.push(String(e)));
  const dom = new JSDOM('<!doctype html><html><head></head><body>' + html + '</body></html>', {
    url: 'https://example.test/', runScripts: 'dangerously', virtualConsole: vc, pretendToBeVisual: true,
    beforeParse(win) {
      const R = win.Date, off = now - R.now();
      win.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } };
      win.localStorage.setItem('liftlog.v1', JSON.stringify(store));
      win.scrollTo = () => {};
      if (opts.before) opts.before(win);
      win.eval(lib);
    },
  });
  await sleep(opts.wait || 1100); // the switch waits for the start-up GitHub check
  const w = dom.window, d = w.document;
  const $ = (s) => d.querySelector(s), $$ = (s) => Array.from(d.querySelectorAll(s));
  const txt = () => $('#app').textContent;
  const act = (name, attrs = {}) => {
    const el = $(`[data-act="${name}"]` + Object.entries(attrs).map(([k, v]) => `[data-${k}="${v}"]`).join(''));
    if (!el) throw new Error('no element ' + name + JSON.stringify(attrs) + '\n' + txt().slice(0, 600));
    el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  };
  const db = () => JSON.parse(w.localStorage.getItem('liftlog.v1'));
  return { w, $, $$, txt, act, db, errors };
}
const at = (s) => new Date(s).getTime();

const press = (t, el) => el.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true }));
const v1 = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'v1-plan.json'), 'utf8'));
const names = (s, r) => r.items.map((i) => s.exercises[i.exId].name);
const shape = (r) => r.items.map((i) => i.sets.length + 'x' + i.sets[0].reps + '-' + i.sets[0].repsMax).join(' ');
const PULL = '4x6-8 4x5-6 3x6-8 3x8-10 3x10-12', PUSH = '4x4-5 3x6-8 3x5-6 3x5-5';

(async () => {
  const mon = at('2026-12-07T08:00:00');

  // 1. never switched to the old plan: 1 Push / 2 Pull / 3 Mix, with exercises under other names
  const old = oldData(mon);
  Object.assign(old.exercises, { rdl: { name: 'Romanian Deadlift', muscle: 'Legs' }, myLat: { name: 'Lat Pull Down (wide)', muscle: 'Back' }, dbr: { name: 'Dumbbell Romanian deadlift', muscle: 'Legs' } });
  old.sessions.s2 = { routineId: 'b', routineName: '2 Pull', startedAt: mon - 5e8, finishedAt: mon - 5e8 + 1000, idx: 0, items: [{ exId: 'myLat', name: 'Lat Pull Down (wide)', muscle: 'Back', mode: 'reps', sets: done(4, 55, 8) }, { exId: 'rdl', name: 'Romanian Deadlift', muscle: 'Legs', mode: 'reps', sets: done(4, 70, 6) }] };
  const sessionsBefore = JSON.stringify(old.sessions);
  let t = await boot(mon, old);
  let s = t.db(), R = s.routines;
  ok(R.b.name === 'Pull' && R.a.name === 'Push' && !R.c && R.z.name === 'Holiday', 'Pull and Push reuse their routines, Mix removed, other routine kept');
  ok(R.b.order === 1 && R.a.order === 2 && shape(R.b) === PULL && shape(R.a) === PUSH, 'order, exercises, sets and rep ranges ' + shape(R.b) + ' | ' + shape(R.a));
  ok(R.b.items[0].exId === 'myLat' && R.b.items[0].sets[0].kg === 55, 'lat pulldown under another name is reused with its weight');
  ok(R.b.items[1].exId === 'rdl' && R.b.items[1].sets[0].kg === 70, 'barbell RDL reused, dumbbell RDL not merged');
  ok(R.a.items[0].exId === 'bench-press' && s.exercises['bench-press'].note === 'keep me', 'bench keeps id and note');
  ok(names(s, R.b).join('|') === 'Lat Pull Down (wide)|Romanian Deadlift|Seated cable row|Back extension|Reverse fly machine', 'pull names ' + names(s, R.b).join('|'));
  ok(JSON.stringify(s.sessions) === sessionsBefore, 'logged workouts are byte-for-byte unchanged');
  ok(s.settings.plan.v === 2 && s.settings.plan.on === false && s.settings.plan.archive.map((r) => r.name).join() === '2 Pull,1 Push,3 Mix', 'replaced routines kept in archive; checklist stays off');
  ok(t.$('.hero h2').textContent === 'Push', 'Pull was last, so Today suggests Push');
  ok(!/Weekly checklist|Switch to new plan/.test(t.txt()), 'no checklist or offer forced on');
  t.act('tab', { to: 'home' });
  ok(t.$('.rcard.next .rname').textContent === 'Push' && /about 4\d min[\s\S]*about 4\d min/.test(t.txt()), 'Train marks Push, both about 40-45 min');
  const again = await boot(mon, t.db());
  ok(JSON.stringify(again.db()) === JSON.stringify(t.db()), 'second open changes nothing');
  ok(!t.errors.length && !again.errors.length, 'no errors ' + t.errors.concat(again.errors).join(';'));

  // 2. already switched to the fixed-weekday plan (data produced by the previous version)
  const prev = v1(); prev.settings.plan.days = { '2026-12-05': { protein: true } };
  const prevSessions = JSON.stringify(prev.sessions);
  t = await boot(mon, prev); s = t.db(); R = s.routines;
  ok(R.b.name === 'Pull' && R.a.name === 'Push' && !R.c && shape(R.b) === PULL && shape(R.a) === PUSH, 'switched data becomes Pull + Push');
  ok(R.a.items[0].exId === 'bench-press', 'bench still the same exercise');
  ok(s.settings.plan.on === true && s.settings.plan.days['2026-12-05'].protein && s.settings.plan.before.length === 3 && s.settings.plan.archive.length === 3, 'checklist, ticks and older copies kept');
  ok(JSON.stringify(s.sessions) === prevSessions && s.exercises['hip-thrust-machine'], 'history and exercises kept');
  ok(/Weekly checklist/.test(t.txt()) && t.$('.hero h2').textContent === 'Pull', 'old Mix history does not count: Pull first');

  // alternation over two weeks, following the Mon / Wed / Fri pattern
  const finishOne = async (day, base) => {
    const x = await boot(at(day), base);
    const name = x.$('.hero h2').textContent;
    press(x, x.$('.hero [data-act="start"]'));
    if (x.$('[data-act="startDeload"]')) x.act('startFull');
    if (x.$('[data-act="startEx"]')) x.act('startEx');
    x.act('mark', { j: 0, s: 'done' });
    x.act('quitAsk'); x.act('pause'); x.act('tab', { to: 'today' }); x.act('resume');
    x.act('finish'); await sleep(60);
    return { name, store: x.db(), x };
  };
  let store = t.db(), seq = [];
  for (const day of ['2026-12-07', '2026-12-09', '2026-12-11', '2026-12-14', '2026-12-16', '2026-12-18']) { const r = await finishOne(day + 'T08:00:00', store); seq.push(r.name); store = r.store; }
  ok(seq.join() === 'Pull,Push,Pull,Push,Pull,Push', 'two weeks alternate: ' + seq.join());
  t = await boot(at('2026-12-19T08:00:00'), store);
  ok(t.$('.hero h2').textContent === 'Pull', 'suggestion also shows on a non-lifting day');
  t = await boot(at('2026-12-18T20:00:00'), store);
  ok(/Push done ✓/.test(t.txt()) && /Next lift: Pull/.test(t.txt()), 'after lifting Today shows done and what is next');

  // checklist can be turned on from Settings
  t = await boot(mon, oldData(mon)); t.act('tab', { to: 'settings' }); t.act('checklistOn'); await sleep(40); t.act('tab', { to: 'today' });
  ok(/Weekly checklist/.test(t.txt()) && /0 of 12|\d+ of 12/.test(t.txt()), 'checklist turns on');

  // week 5 deload still works
  const dstore = v1(); dstore.settings.plan.start = at('2026-12-07T00:00:00'); dstore.sessions = {};
  t = await boot(at('2027-01-04T08:00:00'), dstore);
  ok(/week 5 · deload/.test(t.txt()), 'week 5 is a deload');
  press(t, t.$('.hero [data-act="start"]')); t.act('startDeload'); await sleep(30);
  ok(Object.values(t.db().sessions)[0].items[0].sets.length === 3, 'one fewer set');

  // 3. GitHub copy is newer than the phone: pull first, then switch, then save; never overwrite the newer copy with old data
  const phone = oldData(mon), cloud = oldData(mon);
  cloud.sessions.s9 = { routineId: 'a', routineName: '1 Push', startedAt: mon - 1e8, finishedAt: mon - 1e8 + 5, idx: 0, items: [{ exId: 'bench-press', name: 'Barbell Bench Press', muscle: 'Chest', mode: 'reps', sets: done(3, 42.5, 6) }] };
  const asBackup = (d) => ({ app: 'lift-log', version: 1, data: Object.fromEntries(Object.entries(d).map(([c, o]) => [c, Object.entries(o).map(([id, v]) => Object.assign({ id }, v))])) });
  const puts = [];
  t = await boot(mon, phone, { wait: 4200, before: (w) => {
    w.localStorage.setItem('liftlog.sync', JSON.stringify({ repo: 'x/y', token: 't'.repeat(30) })); w.localStorage.setItem('liftlog.sync.sha', 'old');
    w.fetch = async (u, o) => { if (o && o.method === 'PUT') { puts.push(JSON.parse(Buffer.from(JSON.parse(o.body).content, 'base64').toString())); return { ok: true, status: 200, json: async () => ({ content: { sha: 'n' + puts.length } }) }; }
      return { ok: true, status: 200, json: async () => ({ sha: 'new', content: Buffer.from(JSON.stringify(asBackup(cloud))).toString('base64') }) }; };
  } });
  s = t.db();
  ok(s.sessions.s9 && s.settings.plan.v === 2 && !s.routines.c, 'cloud copy pulled, then switched');
  const lastPut = puts[puts.length - 1];
  ok(lastPut && lastPut.data.sessions.some((x) => x.id === 's9') && lastPut.data.routines.every((r) => r.name !== '3 Mix') && lastPut.data.settings.some((x) => x.id === 'plan' && x.v === 2), 'switched data saved back to GitHub with the newer workout in it');

  // offline at start-up still switches
  t = await boot(mon, oldData(mon), { before: (w) => { w.localStorage.setItem('liftlog.sync', JSON.stringify({ repo: 'x/y', token: 't'.repeat(30) })); w.fetch = async () => { throw new Error('offline'); }; } });
  ok(t.db().settings.plan.v === 2, 'switches when offline');
  // an empty phone is left empty, so a GitHub copy can be loaded into it
  t = await boot(mon, {});
  ok(!t.db().routines && !(t.db().settings || {}).plan, 'empty phone is not filled in');

  // progression: top of the range on every set -> +2.5, deadlift +5, dumbbells +2, back extension can start from body weight
  const base = (await boot(mon, oldData(mon))).db(), pid = base.settings.plan.rids;
  const hist = (rid, rows, when) => ({ routineId: rid, routineName: 'x', startedAt: when - 1000, finishedAt: when, idx: 0, items: rows.map(([i, kg, reps]) => { const it = base.routines[rid].items[i]; return { exId: it.exId, name: base.exercises[it.exId].name, muscle: 'Back', mode: 'reps', sets: reps.map((r) => ({ kg, reps: r, tMin: it.sets[0].reps, tMax: it.sets[0].repsMax, secs: 0, status: r ? 'done' : 'skipped' })) }; }) });
  base.sessions = { h1: hist(pid.pull, [[0, 55, [8, 8, 8, 8]], [1, 70, [6, 6, 6, 6]], [2, 50, [8, 8, 7]], [3, 0, [10, 10, 10]], [4, 30, [12, 12, 0]]], mon - 4e8), h2: hist(pid.push, [[1, 22, [8, 8, 8]]], mon - 2e8) };
  const see = async (rid, i) => { const x = await boot(mon, JSON.parse(JSON.stringify(base))); x.act('tab', { to: 'home' }); x.act('start', { id: rid }); if (i) { x.act('exlist'); x.act('jump', { i }); } return x; };
  let x = await see(pid.pull, 0);
  ok(/Use 57\.5 kg/.test(x.txt()) && /Last time, [A-Z][a-z]+.*: 55 kg x 8, 8, 8, 8/.test(x.txt()), 'lat pulldown: +2.5 and last session shown');
  x = await see(pid.pull, 1); ok(/Use 75 kg/.test(x.txt()), 'deadlift +5');
  x = await see(pid.pull, 2); ok(!/Use /.test(x.txt()) && /50 kg x 8, 8, 7/.test(x.txt()), 'no suggestion when one set is short');
  x = await see(pid.pull, 3); ok(/Use 2\.5 kg/.test(x.txt()), 'back extension at body weight suggests adding 2.5');
  x = await see(pid.pull, 4); ok(!/Use /.test(x.txt()), 'no suggestion when a set was skipped');
  x = await see(pid.push, 1); ok(/Use 24 kg/.test(x.txt()), 'dumbbells go up in 2s');

  // quitting early: one tap, no questions, everything logged is kept, the rest is skipped
  x = await see(pid.pull, 0);
  if (x.$('[data-act="startEx"]')) x.act('startEx');
  x.act('mark', { j: 0, s: 'done' }); x.act('mark', { j: 1, s: 'done' });
  ok(x.$$('.dock [data-act="finish"]').length === 1, 'one Finish workout button while other exercises remain');
  x.act('finish'); await sleep(60);
  const cur = () => Object.values(x.db().sessions).sort((a, b) => b.startedAt - a.startedAt)[0];
  let q = cur();
  ok(!x.$('.sheet') && /Workout complete/.test(x.txt()), 'no question, straight to summary');
  ok(q.finishedAt && q.items[0].sets.map((y) => y.status).join() === 'done,done,skipped,skipped' && q.items.slice(1).every((i) => i.sets.every((y) => y.status === 'skipped')), 'logged sets kept, rest skipped');
  ok(/Skipped/.test(x.txt()) && /2 skipped/.test(x.txt()), 'summary says what was skipped');
  x.act('walkLog'); await sleep(40);
  const log = x.db().settings.acts.log;
  ok(log.length === 1 && log[0].t === 'walk' && log[0].min === 20 && !x.$('.sheet'), 'walk logged in one tap');
  ok(x.$('[data-act="walkLog"]').disabled, 'cannot double-log the walk');
  x.act('reopen', { id: Object.keys(x.db().sessions).find((k) => x.db().sessions[k].startedAt === q.startedAt) }); await sleep(40);
  q = cur();
  ok(!q.finishedAt && q.items[0].sets.map((y) => y.status).join() === 'done,done,todo,todo', 'an accidental finish can be reopened');
  // from the home screen on a paused workout: time stops at the pause
  x.act('quitAsk'); x.act('pause'); await sleep(30); const pausedAt = cur().pausedAt; await sleep(1100);
  x.act('tab', { to: 'today' }); x.act('finish'); await sleep(60);
  ok(cur().finishedAt === pausedAt, 'finishing a paused workout keeps the time at the pause');
  // finishing with nothing logged is saved but does not flip the suggestion
  x = await see(pid.pull, 0); x.act('finish'); await sleep(40); x.act('go', { to: 'today' });
  ok(x.$('.hero h2').textContent === 'Pull', 'an empty workout does not count as done (last logged was Push)');
  ok(!x.errors.length, 'no errors ' + x.errors.join(';'));

  console.log(fail.length ? fail.length + ' FAILED' : 'ALL PASSED');
  process.exit(fail.length ? 1 : 0);
})().catch((e) => { console.log(e.stack); process.exit(1); });
