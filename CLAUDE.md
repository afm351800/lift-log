# Lift Log — notes for Claude

Read this first. It is the full context for working on this repo in a fresh chat.

## What this is
A personal, single-user workout tracker for the owner's iPhone, in the style of Gymverse (which went paid). It is a static web app installed on the iPhone Home Screen (a PWA). Free forever: no paid services, no App Store account, no API keys.

- Live app: https://afm351800.github.io/lift-log/ (GitHub Pages, serves `main` / root). Pushing to `main` publishes it.
- This repo (`afm351800/lift-log`, public) holds only the app. **Never put personal data here.**
- The owner's data lives in a separate PRIVATE repo, `afm351800/lift-log-data` (a single `data.json`). The app writes to it from the phone using a fine-grained GitHub token the owner pasted into the app. Never touch that repo.
- Clean-room: no Gymverse code, images, videos or branding. Exercise library is the public-domain free-exercise-db (in `lib.js`, photos in `images.js`). The body map SVG paths are MIT (`@mjcdev/react-body-highlighter`).

## The owner (how to work with them)
Alexis is a beginner, no coding experience, easily frustrated by complexity. Do everything in chat, never ask them to use Terminal. Explain in plain words, briefly. Brainstorm and get their pick on LOOK changes before big rebuilds. Push updates yourself and tell them what to do on the phone (usually: close and reopen the app while online).

## Design brief (keep consistent)
Ultra-premium dark: deep lacquered brown ombre background, smoked-glass panels, recessed amber/orange accent, white titles, Helvetica-style font (system stack), tiny turquoise accents only, minimal chrome. Routine titles are bold. No decorative trees/branches. No background photo (they accepted the plain brown).

## Files
- `index.html` — the whole app: CSS, markup shell and ~2300 lines of vanilla ES5-style JS in the last `<script>`. This is the source of truth; edit it directly.
- `lib.js` — generated exercise library data. `images.js` — generated base64 exercise photos (`window.IMGDATA`). Don't hand-edit either.
- `sw.js` — service worker (network first, falls back to cache, so the app works offline). Bump `CACHE` when you change the file list.
- `manifest.webmanifest`, `icon-*.png` — install metadata.
- `dev/test/*.js` — jsdom tests. Run: `cd dev && npm install && for t in run run-db run-scan run-local run-sync run-sound run-features run-recover run-plan; do node test/$t.js | tail -2; done`. Run `node --check` on the extracted script too. All must pass before pushing.

## Architecture (index.html)
- State object `state`; string-template `render()`; click delegation via `data-act` → `A.<action>`; `softRender()` avoids wiping inputs; `go(name, params)` switches views (see the switch in `render()`).
- Data collections: `exercises`, `routines`, `sessions`, `settings` (docs `main`, `body`). `put(col, obj)` / `removeDoc(col, id)` write optimistically.
- Storage adapter: when `window.claude.use('db')` is absent and `window.LIFTLOG_STANDALONE` is true, `localDb()` stores everything in `localStorage` key `liftlog.v1` (this is the real mode on the phone).
- GitHub sync: `SYNC` engine in index.html. After any local write it waits 2.5 s, then PUTs `data.json` to the private data repo through the GitHub contents API. On open it pulls if the remote changed and nothing local is unsent. Config in `localStorage` (`liftlog.sync*`). Backup/restore (copy/paste JSON) is in Settings.
- Body tab: manual report entry form, tap any metric or body part to open its history page (`metricView`). Photo import via Claude exists only in the old Claude-hosted copy; not available here.
- Sounds (louder rebuild 2026-10-18, owner said they were too quiet / missing): `sfx(name)` Web Audio through a master gain + compressor; each note = sine + 2 soft overtones, pitched ~900-2300 Hz (loud on iPhone speaker), volumes 0.45-0.8. Events: start (workout), go (start exercise), set, skip, exercise (last set), rtick (rest 3-2-1), timer (rest over), finish, pr, hold tick/ten/switch/ring. Audio is unlocked on every touch and resumed on return to the app; `navigator.audioSession.type='ambient'` so it mixes with music. On/off in Settings (`settings.main.sound`).
- Dumbbell weights (2026-10-18): the owner's gym has even 2 kg dumbbells (6, 8, 10...). `isDumbbell(exId)` (library equipment or name); the kg +/- snaps to the next even number, and the weight nudge suggests +2 kg. Other exercises keep 2.5 kg steps.
- Owner's routines: Pull and Push (see Training plan below). Coach feature was removed (it needed a paid API key).
- Home "Up next": see Training plan; `upNextId` / `planDays` rotation only applies to data without the Pull / Push setup.
- Weight nudge (`nudgeFor`): if every set last time hit the top of the rep range, offer +2.5 kg with a one-tap button.
- Live new best (`prCheck` in `A.mark`): beating every earlier finished session shows a top toast, `sfx('pr')`, and sets `set.pr` (optional field).
- Finished workouts are editable from Progress › Workouts › Edit (stepper ctx `h`, changes only that set; can also delete the workout).
- Routine page has Duplicate (`A.dupRoutine`), which opens the copy in the editor.
- Motion (added 2026-10-16, owner wants it snappy, never laggy): `render()` puts page content in one `.page` wrapper (`wrapPage`); fixed bars, sheet and toast stay outside it. `go()` plays an iOS-style zoom in/out (`fxKind` uses `DEPTH`; the old page is kept as a `.ghost` copy, `playNav`). The four main tabs (`TAB_ORDER`) slide, and swiping left/right follows the finger (touch handlers near `sw`). Only transform and opacity are animated, blur is paused while moving, `endFx()` cancels instantly on the next tap, and nothing runs with reduced motion. If it ever feels slow on the phone, remove the motion rather than tune it.
- Hold timer (2026-10-16): timed exercises (`mode:'time'`) show a slim timer per todo set in `activeView` (`holdHtml`, `holdTick`, actions `holdToggle`/`holdReset`). Started by hand, kept only in memory (`hold`), never linked to Did it. Blip at 10 s, 5-4-3-2-1, bell at 0 (`SFX.ten/tick/ring`).
- Rename exercise (2026-10-16): pencil button on each exercise card in the routine editor opens the `rename` sheet (`renameAsk`/`renameGo`). It stores `ex.lib` first so the photo and form guide stay linked after the name changes.
- Tabs (2026-10-16): Today · Train · Recover · Progress · Settings (`TAB_ORDER`; Train is view `home`, Library opens from Train). Tab bar is one floating pill with a sliding thumb (`.tabtrack`, `.tab-thumb`); drag along it (`td` handlers) or tap any tab; the thumb glides (FLIP in `render()` via `thumbFrom`/`lastThumb`) and follows page swipes. `render()` defers while a finger is dragging (`td`/`sw`) so touches never lose their target.
- Activity log (2026-10-16): cardio (run, swim) and heat/cold (sauna, hammam, cold shower/plunge) live in settings doc `acts` = `{ id:'acts', log:[{id,t,ts,min,effort?,stroke?,dist?,rounds?,temp?,kind?}] }`, so backup and GitHub sync carry it with no plumbing. Log sheet = sheet type `lg`, stepper ctx `x` (`state.lg`). Calories = Compendium MET x weight (Settings) x hours, shown as a range. Logging cold within 6 h after lifting shows a gentle note.
- Living body map (2026-10-16): `loadEvents` turns finished sessions (and the active one) plus cardio into per-muscle load (main muscle 1, helpers about 0.5, per done set; `exWeights`, `HELP`, `CARDIO_W`). Load fades over `REC_H` hours (back/legs 72, chest/shoulders 48, arms ~36-42). `heatAt` -> 0..1, `heatFill` grey->amber->red. Figure = library outline drawn 10% narrower with plain head/hands (`heatSvg`). Recover tab has a time slider (`state.recT`, updates fills in place via `updateRecMap`).
- Recover tab = two views (2026-10-19, owner's pick): **Coverage** (default) and **Right now** (the old fade-to-grey tiredness map, kept as a toggle, `state.recMode` 'cov'|'now'). Coverage = weighted hard sets per muscle per week, **lifting only (cardio is deliberately not counted, owner's call)**, same weights as the living map (`exWeights`: main 1, helpers ~0.5). `coverage()` averages over 1-4 weeks (`state.recW`) ending on a day set by the slider (`state.recE`, 0 to -84 days); if there is less history than the window it averages over what exists (min 1 week) and says so. Goal `covGoal`: 10 sets/week, 5 for small muscles (`COV_SMALL`); `covLow` = under 90% of goal. `covFill` grey -> amber -> turquoise. Map is `heatSvg` with a `fillFn`; bars are `covRowsHtml` (dashed goal line at 50% of the track); tapping a muscle shows sets/week, total reps, avg reps per set, which routines train it (`covSelHtml`, `trainedBy`). Slider and week chips update in place via `updateCov()`. Test: `dev/test/run-recover.js`. Heat and cold section stays below in both views.
- Today plan (2026-10-16): `planDays(n)` simulates the next days: first routine in rotation whose main muscles are under 0.35 heat; after 3 lifting days in a row, or 5+ days without cardio after 2 lifting days, it plans cardio (an easy swim if legs are tired) or rest. Train's "Up next" follows the same plan. Reminders: stall tip and long no-cardio tip, hideable for the day (localStorage `liftlog.tipsOff`).
- Stall detector: `stallOf` = sessions since the last new best by estimated 1RM (>= 3 -> tip on Today and on the exercise page).
- Share card: `shareSession` draws a 1080x1920 PNG on a canvas (worked-muscle map, time/sets/kg, only real wins), shares via the iOS share sheet, falls back to an image sheet.
- Each side: routine item `sides:true` (editor chip, time mode only), copied to the session item; the hold timer runs side 1, a 5 s "Switch sides" gap, then side 2.
- Exercise notes (2026-10-18): `notesHtml(ex, libId)` puts a dark Notes box at the bottom of every exercise page (workout overview, active sets, form page, Library, Progress exercise). Text lives on the exercise doc (`ex.note`, existing field), so it shows in every routine/workout using that exercise. `saveNote` keeps it in memory per key and `put`s 600 ms after typing stops (and on blur). On a Library page with no matching exercise yet, the first note creates one via `ensureLibEx`. The old header note toggle was removed.
- Settings tab dot (`syncDot`): green = on GitHub, orange = waiting/offline, red = GitHub refused (token). Only shown when sync is connected.

## Training plan: Pull and Push (2026-12-05, replaces the Pull / Push / Mix fixed-weekday plan)
- Two routines only, defined in `PAIR` (sets, rep range, rest seconds; sized for 40-45 min). Owner lifts Mon/Wed/Fri and alternates. Don't add exercises they didn't list.
- `setupPair()` is a one-time switch for old data (settings doc `plan` gets `v:2`): reuses matching exercises (`pairExercise`) so history is kept, rewrites the old Pull/Push routines in place, removes Mix, keeps copies in `plan.archive` (and older `plan.before`). Sessions are never changed. It waits for the start-up GitHub pull. An empty phone is not filled in.
- Suggestion = whichever of Pull / Push was not done last (`nextKind`; a workout with no done set does not count). Same on Today and Train.
- Progression (`nudgeFor`): every set at the top of the range last time -> +2.5 kg, deadlifts +5; dumbbells +2 (deadlift +4). Back extension can start from 0 kg. Each exercise screen lists last session's weights and reps (`lastTimeText`).
- Finish workout (`A.finish`): one tap, on every workout screen, no confirmation. Todo sets become `skipped` with `auto:true`; a paused workout ends at the pause. Summary has "Reopen" (6 h) and a one-tap optional 20 min incline walk (`A.walkLog`, in the `acts` log).
- Owner wants it fast one-handed with no extra screens or prompts: start / next / jump open set logging directly; the overview is behind "Overview".
- Weekly checklist (`plan.on`, turned on in Settings if never switched on): cardio days, daily ticks, minimum day, streak, deload every 5th week (asks deload or full at start). The old catch-up rule is gone.
- Test: `dev/test/run-plan.js` (uses `dev/test/fixtures/v1-plan.json`, data from the previous version). Add it to the test loop.
- Open question: what goes in Thursday's "10 min back block" (currently just a tick).

## Rules for changes
1. **Data safety first.** If you change the shape of stored data (sessions, routines, settings, body log), write a migration that converts the OLD shape when loaded, and test it against old-shaped data, not only empty data. Never drop fields the user already has.
2. The owner's phone keeps data in Safari storage for the Home Screen app, mirrored to the private repo. Changing the app code never touches that data.
3. Keep it a single static site with no build step and no external services. Don't add paid APIs.
4. After editing: run the tests, then commit and push to `main`. Pages redeploys in ~1 minute.
5. Check the layout at phone width (390 px). Playwright + Chromium work for screenshots (serve the folder with `python3 -m http.server`).

## iPhone limits to remember (tell the owner honestly)
No background sync (it syncs when the app is open and online), no vibration, sounds follow the silent switch, wiping Safari/Home Screen app storage before a sync loses unsynced changes (the "Save now" button in Settings forces a sync). Token in the private-repo link expires (owner chose ~1 year): the app shows an error in Settings when it does.

## Ideas tried and dropped
AI coach (2026-10-15): the owner only has Claude Pro (no API). A Claude-hosted page can call Claude on the Pro plan, but tested: it cannot fetch api.github.com (blocked), so it can't share data with this app without copy/paste. Owner chose to drop the coach idea entirely. Don't re-propose unless asked.

## Ideas not built yet
Free on-device report scanning, photo background, more sounds/themes, accent colour picker, compact home view, training calendar, per-exercise rest, plate calculator, strength levels, shared multi-person data repo (discussed with the owner, not started). "Race your last workout" was dropped by the owner.
