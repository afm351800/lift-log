// Training plan: switching from old-shaped data, restore, pairs, progression, deload, catch-up, cardio, checklist.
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
async function boot(now, store) {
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
      win.eval(lib);
    },
  });
  await sleep(80);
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

(async () => {
  const mon = at('2026-12-07T08:00:00');
  let t = await boot(mon, oldData(mon));
  ok(/Switch to new plan/.test(t.txt()), 'old data offers the new plan');
  t.act('planApply'); await sleep(50);
  let s = t.db();
  const R = s.routines, E = s.exercises;
  ok(R.a.name === 'Push' && R.b.name === 'Pull' && R.c.name === 'Mix' && R.b.order === 1 && R.z.name === 'Holiday', 'old routines reused in Pull, Push, Mix order; others kept');
  ok(R.b.items.length === 6 && R.a.items.length === 5 && R.c.items.length === 9, 'exercise counts');
  ok(s.settings.plan.before.length === 3 && s.settings.plan.before[0].items.length === 1, 'old contents backed up');
  ok(R.a.items[0].exId === 'bench-press' && E['bench-press'].note === 'keep me', 'existing bench keeps id and note');
  ok(R.c.items[0].exId === 'hip-thrust-machine' && R.c.items[0].sets[0].kg === 60, 'hip thrust keeps history and weight');
  ok(R.c.items[3].exId !== 'hanging-knee-raise', 'leg raise is not merged with knee raise');
  ok(Object.keys(s.sessions).length === 1, 'history untouched');
  ok(/Plan week 1/.test(t.txt()) && /0 of 12 this week|\d+ of 12 this week/.test(t.txt()), 'Today shows week 1 and checklist');

  // checklist ticks
  t.act('tick', { k: 'protein' }); ok(t.$('[data-k="protein"]').getAttribute('aria-pressed') === 'true', 'daily tick');
  t.act('weekToggle'); t.act('tick', { k: 'weigh', day: String(at('2026-12-07T00:00:00')) });
  ok(/1 of 12 this week/.test(t.txt()), 'weigh-in counts');

  // walk logging
  t.act('lgOpen', { k: 'walk' }); t.act('lgSave'); await sleep(30);
  const walk = t.db().settings.acts.log[0];
  ok(walk.t === 'walk' && walk.min === 20 && walk.rpe === 3 && walk.effort === 'easy', 'walk saved with effort');
  ok(/2 of 12 this week/.test(t.txt()), 'walk counts');
  t.act('lgOpen', { k: 'sprint' }); ok(/6 strides of 20 s/.test(t.txt()), 'week 1 sprint prescription');
  t.act('lgSet', { v: 'bike4' }); t.act('lgSave'); await sleep(30);
  ok(t.db().settings.acts.log.some((a) => a.kind === 'bike4' && a.reps === 4 && a.secs === 240), 'bike intervals saved');

  // pairs on Mix + double progression on hip thrust
  t.act('tab', { to: 'home' }); t.act('start', { id: 'c' });
  ok(/Use 65 kg/.test(t.txt()), 'hip thrust suggests +5 kg');
  ok(/leave 1–2 reps/i.test(t.txt()), 'heavy cue');
  t.act('startEx'); t.act('mark', { j: 0, s: 'done' });
  ok(t.$('h1.display').textContent === 'Chin-up', 'jumps to the pair partner');
  const sess = () => Object.values(t.db().settings && t.db().sessions).find((x) => !x.finishedAt);
  await sleep(20); ok(sess().restTotal === 60, 'pair rest is 60 s');
  t.act('mark', { j: 0, s: 'done' });
  ok(t.$('h1.display').textContent === 'Hip Thrust Machine', 'and back again');
  ok(/Last time 60 kg x 8/.test(t.txt()), 'previous numbers on each set');
  // Work through every set until Finish appears (it shows once no other exercise has sets left).
  for (let n = 0; n < 120 && !t.$('[data-act="finishAsk"]'); n++) {
    if (t.$('[data-act="startEx"]')) { t.act('startEx'); continue; }
    const todo = t.$$('.set.st-todo [data-act="mark"][data-s="done"]')[0];
    if (todo) todo.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true })); else t.act('nextEx');
  }
  t.act('finishAsk'); t.act('finish');ok(/Log the walk|Share/.test(t.txt()), 'summary shown');

  // restore
  t.act('go', { to: 'today' }); t.act('tab', { to: 'settings' }); t.act('planUndoAsk'); t.act('planUndo'); await sleep(40);
  s = t.db();
  ok(s.routines.a.name === '1 Push' && s.routines.c.items.length === 1 && s.settings.plan.on === false, 'restore brings old routines back');
  ok(Object.keys(s.sessions).length === 2, 'logged workout survives restore');
  t.act('planApply'); await sleep(40); ok(t.db().routines.c.items.length === 9, 'can switch again');
  ok(!t.errors.length, 'no errors ' + t.errors.join(';'));
  const applied = t.db();

  // Tuesday after a missed Monday: Pull moves to Tuesday
  applied.sessions = {}; applied.settings.plan.since = mon; applied.settings.plan.start = at('2026-12-07T00:00:00'); applied.settings.acts = { log: [] };
  t = await boot(at('2026-12-08T08:00:00'), applied);
  ok(/Pull · catch-up/.test(t.txt()) && /Easy bike/.test(t.txt()), 'missed Pull moves to Tuesday');
  t = await boot(at('2026-12-09T08:00:00'), applied);
  ok(!/catch-up/.test(t.txt()), 'no catch-up on a lift day');

  // week 5 deload
  t = await boot(at('2027-01-04T08:00:00'), applied);
  ok(/Plan week 5 · deload/.test(t.txt()), 'week 5 is a deload');
  t.act('start', { id: 'b' }); ok(/Deload week/.test(t.txt()), 'asks before deload');
  t.act('startDeload'); await sleep(30);
  const dl = Object.values(t.db().sessions)[0];
  ok(dl.deload && dl.items[0].sets.length === 3 && dl.items[5].sets.length === 1, 'one fewer set');
  ok(!t.errors.length, 'no errors ' + t.errors.join(';'));
  console.log(fail.length ? fail.length + ' FAILED' : 'ALL PASSED');
  process.exit(fail.length ? 1 : 0);
})().catch((e) => { console.log(e.stack); process.exit(1); });
