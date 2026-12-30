# AudioVisualizer (React)

Audio-reactive 3D visualizations in the browser. The user picks an audio source (screen/tab audio or an input device such
as Stereo Mix), and each visualizer renders a three.js scene that reacts to it. The app was ported from Angular; the
standards below are the ones agreed during that port. Follow them so new code reads like the existing code.

## Commands
| Task | Command |
|---|---|
| Dev server (HMR) | `npm run dev` |
| Format all files / check formatting (Prettier) | `npm run format` / `npm run format:check` |
| Lint (ESLint, type-aware) | `npm run lint` |
| Type-check the app and `e2e/` (also regenerates route types) | `npm run typecheck` |
| Unit tests (vitest, node environment by default) | `npm run test` |
| Unit tests with coverage (fails under 95%) | `npm run test:coverage` |
| Production build (static SPA → `build/client`) | `npm run build` |
| Bundle-size budgets: every bundle and every page against its own limit, plus the ownership, import-boundary and dev-only rules (reads the existing build and its `bundle-graph.json`; see "Bundles and loading" in `docs/agents/architecture.md`) | `npm run size` (`-- --json <file>` also writes the report) |
| End-to-end tests (Playwright; builds must exist, serves via wrangler) | `npm run test:e2e` (first time: `npm run test:e2e:install`) |
| Only the visual-regression specs (Linux baselines) | `npm run test:e2e:visual` |
| Smoke tests against production (or `BASE_URL`) | `npm run test:smoke` |
| Lighthouse budget on `/` (reads the existing build) | `npm run lighthouse` |
| Offline rhythm evaluation over labelled WAVs | `npm run eval:rhythm -- <dataset-dir>` (no args prints usage) |
| Play a local track through a visualizer and record its bass telemetry (dev only, see `docs/agents/debug-harness.md`) | `npm run debug:viz -- --dir <folder> --track <file> --viz <name> [--seconds N] [--from T] [--shots t1,t2] [--reselect N] [--then <name> [--settle S]] [--toggle <label>]... [--character <id>] [--no-normalize] [--headless]` (`--viz` also takes a lab concept's id, opened at `/lab?p=<id>`, where `--then`, `--reselect` above 1 and `--character` are refused and a page error fails the run; `--character` picks the dancing-character visualizer's character before recording; `--toggle` clicks that settings checkbox before recording, for example `--toggle Focused` for cubes' or bass-ink's full-spectrum mode; `--then` moves to a second visualizer in the same page, without a reload, and plays the track again there; `--settle S` waits S seconds, 0 to 10, after the move first) |
| Reprint the windowed summary of a recorded telemetry CSV | `npm run debug:summary -- <telemetry.csv> [--bpm N] [--window S] [--reaction COLUMN]` |
| Compare two or more recordings of one track on track time (tempo, beat grid and bass-ink or lab reactions) | `npm run debug:repeat -- <a.csv> <b.csv> [...] [--bpm N]` |
| Measure every WAV in a folder offline through the app's rhythm and hub pipeline and write the acceptance scorecard (`.json` and `.md`); `--write-baseline` also writes the baseline the check compares against; `--set NAME=VALUE` (repeatable) overrides a `rhythmConfig.ts` constant for the run as `ablate:rhythm` does, needs an explicit `--out`, cannot be combined with `--write-baseline`, and is recorded in the output's `header.overrides`. Dev only: the audio is never committed | `npm run scorecard -- [--dir <folder>] [--bass-dir <folder>] [--out <basename>] [--write-baseline] [--set NAME=VALUE]...` (defaults `.debug-in`, `.bass-corpus`, `docs/agents/hub-scorecard.cells`; `--bass-dir` is the DJ-mix bass corpus of `npm run bass:corpus`, a missing folder only warns and leaves its bass cells unavailable; `--help` prints usage) |
| Compare the current scorecard with the baseline and exit 1 when a blocking cell that passed got worse, a `.beats.json` hash changed, or the baseline is missing | `npm run scorecard:check -- [--current <file.json>] [--baseline <file.json>]` |
| Record the live scorecard cells of one visualizer (4 `debug:viz` runs per applicable track, one at a time; run it from the main checkout), or `--ingest` existing run folders, with `--prehub` for runs of the pre-hub build; writes `docs/agents/hub-scorecard.live.json`, which `npm run scorecard` merges. Dev only | `npm run scorecard:live -- --viz <name> [--dir <folder>] [--tracks a.wav,b.wav] [--runs N] [--seconds S] [--headless] [--ingest <folder> ...] [--prehub] [--out <file.json>]` (`--help` prints usage) |
| Check that two visualizers behave the same in either order in one page session (AC11): records alternating `debug:viz --viz A --then B` and `--viz B --then A` sessions, one at a time from the main checkout, or `--ingest` existing ones, and compares each visualizer's hub signals and reaction cells when it led and when it followed; writes `docs/agents/hub-scorecard.order.json` and `.md`, a report (exit 0 even when rows fail). Dev only | `npm run scorecard:order -- --pair A,B [--dir <folder>] [--tracks a.wav,b.wav] [--sessions N] [--seconds S] [--settle S] [--headless] [--ingest <folder> ...] [--out <basename>]` (defaults `.debug-in`, `drums-128.wav,imyourgirl.wav,syncopationbass2.wav`, 2 sessions per order; `--help` prints usage) |
| Score bass ink's section phase offline against the `sectionSpans` of each WAV's `.bass.json` (rhythm and hub pipeline on a 60 Hz clock, exits 1 when an acceptance floor is missed); `--set NAME=VALUE` overrides a constant for the run and `--write-fixtures`/`--fixtures` write and score the committed per-tick features. Dev only: the audio is never committed | `npm run phase:check -- [--dir <folder>] [--tracks a.wav,b.wav] [--set NAME=VALUE]... [--write-fixtures] [--fixtures]` (defaults `.debug-in`, `fredagain1.wav,fredagain2.wav`; `--help` prints usage) |
| Measure the candidate inputs of the dancer's bass gate offline (hub low end, `BassPulse` at worklet frame times, pre-hub, both as two gates, and the hub layers' bassline and kick): false opens on seeded random bass against the gate specs' bounds, and seconds from the dancer's lock to the first opening on every kick track of a folder. Dev only | `npm run probe:gate-inputs -- [--patterns N] [--beats 120,400] [--dir <folder>]` (defaults 300, `120,400`, `.debug-in`; `--help` prints usage) |
| Tune the dancer's bass gate rule offline: replays every track and random-bass pattern once, then re-steps only the gate per row of `bassGateConfig` overrides (base first, then the `--grid` product with every `--set`) and prints false opens, seconds from the dancer's lock to the first opening on kick tracks (within 4 s and 2 s, sum, max) and the no-kick tracks that opened. Dev only | `npm run sweep:gate -- [--dir <folder>] [--patterns N] [--beats 120,400] [--set NAME=VALUE]... [--grid NAME=v1,v2,...]... [--detail] [--json <file>]` (defaults `.debug-in`, 300, `120,400`; `--help` prints usage) |
| Remove a git worktree safely: refuses while anything inside it is a symbolic link or junction (`git worktree remove` deletes through a junction on Windows), or with `--unlink` removes the links themselves first; never the main checkout | `npm run worktree:remove -- <worktree path> [--unlink]` (`--help` prints usage) |
| Replay a recording's bass-gate inputs through a named gate rule (dev only, see `docs/agents/debug-harness.md`) | `npm run replay:gate -- <telemetry.csv> --rule NAME [--bump-margin N] [--bump-gain N]` |
| Print one row per beat the tracker declares on a WAV, run exactly as the scorecard runs it: error against the sibling `.beats.json` taps, the phase check's best place and ratio, the correction's chosen onset, period and grid epoch, with the dancer's gate and lock times and the scorecard's `beat.errorMedianMs` in the header. Dev only (see `docs/agents/debug-harness.md`) | `npm run trace:beats -- <wav> [--set NAME=VALUE]... [--from S] [--to S] [--window S] [--json <file>]` (no args prints usage) |
| Time the tracker (`RhythmAnalyzer.pushFrame` and `updatePhase` per frame, `BeatTracker` included) of a base git ref against the working tree, interleaved in one process, and print the median ns per frame and the branch/base ratio. Advisory, not a CI gate. Dev only | `npm run bench:tracker -- [--dir <folder>] [--tracks a.wav,b.wav] [--runs N] [--base <git ref>]` (defaults `.debug-in`, five tracks, 7, `main`; no args prints usage) |
| Run the rhythm pipeline over a WAV with `rhythmConfig` constants overridden (no app change) | `npm run ablate:rhythm -- <wav> --set NAME=VALUE [--set ...]` |
| Check the band onset detector against its bounds on the synthetic tracks and a folder of tapped WAVs, once per grid point of `rhythmConfig` overrides | `npm run sweep:onsets -- [--dir <folder>] [--grid NAME=v1,v2] [--set NAME=VALUE] [--no-kick <name>]` (`--help` prints usage) |
| Print tempo-versus-dotted-rival evidence for a folder of WAVs with `.bpm` sidecars, or regenerate the derived fixtures | `npm run probe:rhythm -- <dir> [--write-fixtures <dir>]` |
| Generate the DJ-mix bass corpus (house-techno, drum-and-bass, dubstep-bass, hiphop-trap; `tuning` and `heldout` splits, a short held-out mix and a +6 dB loud variant per mix) as `<name>.wav`, `.bass.json` (exact kick, note, bass-envelope and absent-span labels), `.beats.json` and `.bpm`. Deterministic: reruns are byte-identical. The labels are committed under `scripts/ground-truth/bass-sidecars/`, the audio never is (see "Bass corpus" in `docs/agents/debug-harness.md`) | `npm run bass:corpus -- [--out <dir>] [--split tuning\|heldout\|all] [--short-only]` (default `.bass-corpus`; `--help` prints usage) |
| Write the synthetic ground-truth tracks (WAV, `.beats.json`, `.bpm`) used to measure alignment | `npm run ground-truth -- <out-dir>` (no args prints usage) |
| Print beat, tempo and onset alignment against `.beats.json` ground truth for a folder of WAVs | `npm run eval:rhythm -- <wav-dir> --alignment` |
| Tap along to a local track to make its `.beats.json` (dev only, see `docs/agents/tap-along.md`) | `npm run tap:beats -- --dir <folder> --track <file> [--calibrate] [--force] [--mode kick\|bass\|span --genre <genre> [--bpm N] [--from S] [--to S] [--snap]]`, or `npm run tap:beats -- --dir <folder> --replay <events.json>` (the `--mode` forms merge tapped kicks, bass notes or spans into `<track>.bass.json`, see "Bass labels" in that doc; a pass that fails to merge or write saves its key presses under `.debug-out/tap-along/` for `--replay`) |
| Estimate the capture delay of tab audio or an input device on this machine by loopback (dev only, see `docs/agents/capture-delay.md`) | `npm run measure:capture-delay -- --source <tab, device or direct> [--device <label>] [--clicks N] [--interval S] [--out <file.json>]` (no args prints usage) |
| Add a dancing-character character from a downloaded rigged GLB/glTF/FBX: reads the license from Sketchfab (or the flags), refuses NC/ND and flagged rips, writes a bone map (Mixamo-style rigs), converts it in Blender within `--max-mb`, builds and tunes its dances, then adds its files, registry entry and `CREDITS.md` section and runs the registry and asset specs (see `docs/agents/character-sourcing.md`). Dev only | `npm run character:add -- --input <file> --id <kebab-id> --title <Title> (--sketchfab <url> \| --author <name> --license CC0\|CC-BY\|CC-BY-SA --license-version <v> --source-url <url>) [--kind sourced\|fan-art --trademark-note <text> --license-note <text>] [--map <bone-map.json>] [--skin-material <name> \| --no-tint] [--max-mb 3] [--dry-run] [--keep-work]` (`--help` prints usage) |
| Build a character's dances file (`dances.glb` beside its model) from the CMU mocap files (downloaded into memory and sha256-verified when no `<input-dir>` is given, about 25 MB, or read from a local folder), then validate it against the dance contracts; a `tuning.json` beside the model adjusts the recipes. Dev only | `npx esbuild scripts/dancing-character-dances/build.ts --bundle --platform=node --format=esm --packages=external --log-level=warning --outfile=node_modules/.cache/build-dances.mjs && node node_modules/.cache/build-dances.mjs [<input-dir>] --model <character.glb> [--out <file>]` |
| Regenerate the E2E audio fixture | `npm run e2e:fixture` |
| Regenerate the AVIF/WebP card images from the PNGs in `public/visualization-images/` | `npm run images` |
| Capture the landing card images in the enhanced look by playing a local track through each visualizer on the dev server (starts its own on a free port). Without `--install` it explores: frames every `--step` s from `--first` s plus each recipe's current frame, and a contact sheet, into `--out`; `--install` takes only each recipe's frame (track, time, settings and camera in `scripts/card-images/recipes.ts`) and replaces `public/visualization-images/<name>.png`, then run `npm run images`. The audio plays live, so a retake shows the same moment but not identical pixels. Dev only | `npm run cards:capture -- [--viz a,b] [--dir <folder>] [--out <folder>] [--frames N] [--first S] [--step S] [--track <file>] [--install] [--headless]` (defaults all, `.debug-in`, `.debug-out/cards`, 6, 6, 4; `--help` prints usage) |
| Re-render the landing title image after changing `scripts/title-banner/` | `npm run title-banner` |
| Release helper used by the version/release workflows (`check-title`, `expected-version`, `write-version`, ...); lives in `tpetrus/ci-workflows` now and is mainly for the workflows' own internal use (the `release-cli` composite action) — a human only needs this npx form for the rare manual-recovery case under "Versioning and releases" | `npx --yes --package=github:tpetrus/ci-workflows#vX.Y.Z ci-tools release <command>` (`vX.Y.Z` is the ci-workflows tag `.github/workflows/` currently pins) (no args prints usage) |
| Serve the build locally like production | `npm run preview` (wrangler dev) |
| Manual deploy (normally not needed, see "CI and deploys") | `npm run deploy` |

Before finishing any change: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test:coverage` and
`npm run build` must pass with no errors. For anything that renders, also run `npm run test:e2e` and check it in
`npm run dev` (see "Verifying changes" below). CI runs all of these on every pull request.

## Stack
- **React 19 + React Router 8 in framework mode, SPA (`ssr: false`).** Routes live in `app/routes.ts`; route modules in
  `app/routes/`. Read `.agents/skills/react-router/` before changing routing.
- **three.js r186** (pinned exactly; addons import from `three/addons/...`). Do not upgrade it as part of other work.
- **Web Audio API** for capture and analysis. Everything is client-side; there is no server.
- **Tailwind CSS 4** via `@tailwindcss/vite`, entry `app/app.css`. CSS Modules only where a component needs real CSS.
- **TypeScript strict**, path alias `~/` → `app/` (from `tsconfig.json` `paths`).
- **Deploy:** Cloudflare Workers static assets (`wrangler.jsonc` serves `build/client`, SPA fallback for deep links).
  Cloudflare Workers Builds deploys every push to `main` to production (https://audio-visualizer.mypoke.workers.dev)
  and every PR branch to a preview URL. GitHub Actions only checks; it never deploys.
- **Tooling:** Node 24 (`.nvmrc`), Prettier, ESLint 9 flat config (`eslint.config.js`), Vitest, Playwright (Chromium),
  the bundle checker in `scripts/bundles/`, Lighthouse CI. `.github/workflows/` here holds thin caller workflows; see below for where the actual
  CI/CD logic lives.

This repo's CI/CD is now built on [`tpetrus/ci-workflows`](https://github.com/tpetrus/ci-workflows): the build,
test, release and version-bump logic lives there as reusable workflows and composite actions. Changes to that shared
pipeline behavior belong in that repo, not here — this repo's own `.github/workflows/*.yml` files are now just thin
callers that pass in repo-specific inputs (build directory, shipped-path prefixes, secrets).

**How ci-workflows is pinned.** Every `uses: tpetrus/ci-workflows/...` reference is an exact version tag
(`@v0.2.0`), not a SHA and not a moving `@v1`. Releases are immutable from v0.1.4 on (v0.1.3 predates the setting) and
nobody moves tags. Third-party actions stay SHA-pinned; `.github/zizmor.yml` lets `tpetrus/*` use a ref-pin and keeps
hash-pinning for everything else. Dependabot's github-actions updater bumps exact-tag refs to newer same-precision tags
(for example `v0.1.3` to `v0.1.4`). The `npx` commands in these docs use a `vX.Y.Z` placeholder for the tag the
workflows currently pin, so nothing here needs a hand edit when a bump lands. `.github/dependabot.yml` exempts
`tpetrus/ci-workflows*` from the 7-day cooldown (our own releases need no wait) and gives it its own group.

## Where things live
```
app/
  root.tsx, routes.ts            app shell (AudioProvider, RhythmProvider) and route table
  routes/                        thin route modules: meta + render a feature page (default export required here)
  features/
    audio/                       AudioEngine (framework-free), storage, React bindings, guard, source dialog
    rhythm/                      tempo / beat / 3-vs-4 meter / song-change tracker: pure DSP modules, worklet, RhythmTracker
    landing/                     landing page, title banner (a pre-rendered image), visualization cards
    visualizers/<name>/          one folder per visualizer (page, scene hook, controls, config, pure maths, classes)
    visualizers/meshes/          shared mesh classes + GLSL shader strings
    visualizers/shared/reactions/  how visualizers react to the music (bass swell, high-band pulse, set director) and its
                                  tunables; imports nothing from a visualizer folder
    visualizers-lab/             DEV-only concept lab at /lab (production redirects to /): prototypes compared on
                                  one audio source, on bass ink's reactions; see docs/agents/lab-concepts.md
  components/                    shared, feature-agnostic UI (ControlPanel, PerformanceStats, RhythmStats)
  hooks/                         shared hooks (useThreeScene, useLatestRef)
  test/                          shared test fakes and helpers (not shipped)
  lib/three/                     three.js helpers (disposeScene, createOrbitView)
public/                          static files served from / (title-banner.*, visualization-images/, _headers)
e2e/                             Playwright specs and fixtures; its own TypeScript program (e2e/tsconfig.json)
  visual.spec.ts-snapshots/      Linux screenshot baselines (regenerate with the "Update visual snapshots" workflow)
scripts/                         node scripts that stay local (rhythm evaluation, smoke-test runner, card images);
                                  the lockfile check and release helper now live in `tpetrus/ci-workflows`
  title-banner/                  landing title scene, font JSON and renderer (`npm run title-banner`)
  card-images/                   landing card captures in the enhanced look and their recipes (`npm run cards:capture`)
  dancing-character-dances/      builds and validates a character's dance clips GLB from the CMU mocap files (see the Commands table)
  add-character/                 `npm run character:add`: converts, tunes and registers a new dancing character
.github/                         thin caller workflows (the actual CI/CD logic lives in `tpetrus/ci-workflows`) and
                                  Dependabot config
```

## Rules that matter most
Full detail and the reasons are in the docs below; these are the ones most often gotten wrong.
1. **Named exports only.** The only default exports are `app/root.tsx`, `app/routes.ts` and modules in `app/routes/`
   (React Router requires them).
2. **Logic lives outside React.** Audio is the framework-free `AudioEngine`; three.js content lives in classes and pure
   functions. Components and hooks only wire lifecycles and render UI.
3. **Never read React state inside a render loop.** The scene is built once; it reads changing values through refs
   (`useLatestRef`, `valuesRef`). Per-frame values never go into `useState`.
4. **Every resource has an owner that frees it.** GPU objects are disposed, audio nodes are disconnected, timers and
   listeners are cleared, effects return a cleanup. StrictMode double-mounts in dev to catch misses.
5. **No allocation per frame.** Preallocate typed arrays, `Color`s, `Matrix4`s and dummies; update in place.
6. **Reuse the shared pieces** instead of re-implementing them: `useThreeScene`, `createOrbitView`, `disposeScene`,
   `useLatestRef`, `useControlValues` + `ControlPanel`, `useAudio`/`useAnalyser`, `RequireAudio`, `useRhythm` (beat/bar
   phase and counters from `tracker.state`), `visualizers/shared/reactions/` (bass swell, high-band pulse, set director).
   When a second feature needs code from a first one, move it to shared code; never import across visualizers or copy it.
7. **Comments explain why**, in plain sentences, above the code they describe. Keep the existing ones when moving code.

## Read before working
- `docs/agents/architecture.md`: how audio, routing, scenes and controls fit together, and the contracts between them.
- `docs/agents/conventions.md`: code style, naming, TypeScript/React/three.js/Web Audio rules, with examples.
- `docs/agents/debug-harness.md`: the dev-only harness for debugging how a visualizer reacts to a real track.
- `docs/agents/rhythm-stability-results.md`: where tempo and bassline stability stands, known costs and what to refine next.
- `docs/agents/audio-alignment-findings.md`: measured root causes of the visuals not following the music, and what each
  later fix must beat. `docs/agents/audio-presentation-audit.md` has each visualizer's inputs, smoothing and reaction delay.
- `docs/agents/tap-along.md`: making beat ground truth for a local track by tapping along.
- `docs/agents/capture-delay.md`: estimating how late captured audio arrives, and what the sync offset is for.
- `docs/agents/character-sourcing.md`: finding or making a dancing-character character (licenses, AI tools, `convert.py`,
  dances build, registry entry and credits).
- `docs/agents/lab-concepts.md`: adding or changing a concept in the DEV-only lab (`/lab`): the shared reactions every
  concept uses, the light and motion rules, the starter to copy, testing and recording.
- `.agents/skills/add-visualizer/SKILL.md`: step-by-step for adding a new visualizer (the most common task).
- `.agents/skills/react-router/SKILL.md`: React Router framework-mode reference.

Use `app/features/visualizers/cubes/` and `app/features/visualizers/trio-color-wave/` as the reference
implementations; new code should look like them.

## Verifying changes
- `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test:coverage` and `npm run build` pass.
- `npm run test:e2e` passes (after `npm run build`). It automates the manual checks below in Chromium with a fake
  microphone and software WebGL: every visualizer renders one `<canvas>` and `/` none, controls, camera lock and reset
  view work, the audio source can be switched, round trips to each visualizer release their WebGL context, deep links
  redirect or resume correctly, there are no serious axe violations, and the page logs no errors.
- Still look at it in `npm run dev` when you change how something looks or moves: the tests check that the scene
  renders and doesn't leak, not that it looks right. Choose an audio source on `/`, open each visualizer, change
  controls, and watch the console for errors and "Too many active WebGL contexts" warnings.
- Deploy-affecting changes: `npm run preview`, then load `/`, `/cubes` and `/trio-color-wave` directly by URL; the PR's
  Cloudflare preview URL (posted on the PR) is the same check against the real host.

## Worktrees and local test data
- **Never link shared folders into a worktree.** No junction or symlink to the main checkout's `node_modules`,
  `.debug-in` or anything else: `git worktree remove` on Windows deletes through a junction into its target. On
  2026-11-20 that emptied the main checkout's `node_modules` and `.debug-in` (the audio came back only from a Previous
  Versions copy). Give each worktree its own `npm ci`, and point the dev tools at the main checkout's tracks with their
  `--dir` option instead.
- **Remove worktrees with `npm run worktree:remove -- <path>`**, not `git worktree remove` directly; it refuses while a
  link is inside.
- **`.debug-in` is only partly committed.** The audio is local and never committed (this repo is public and much of the
  music is not ours to publish); keep your own backup of it outside the repo. The tapped `.beats.json`, `.bpm` and
  `tap-calibration.json` are committed, byte for byte (`.gitattributes`, `.prettierignore`), because the scorecard
  baseline checks each `.beats.json` by hash and they cannot be recreated.

## CI and deploys
Every pull request runs these checks, and `main` requires them to pass before merging. All of the actual CI/CD logic
runs in the shared [`tpetrus/ci-workflows`](https://github.com/tpetrus/ci-workflows) repo; the files under
`.github/workflows/` here are thin callers that invoke its reusable workflows with this repo's own inputs. The table
below names the calling workflow file in this repo and the job(s) it runs inside the shared repo's reusable workflow.
**Caveat:** GitHub sometimes displays a job from a called reusable workflow under a compound name
(`<caller job> / <inner job>`) rather than the inner job name alone, so the exact string the branch ruleset and PR
checks list may not match what's written here — treat these names as best-effort from reading the workflow files,
not as confirmed, until they're observed on a real PR's checks, and correct this table then.

| Check (calling workflow → job(s) in the shared reusable workflow) | What it gates |
|---|---|
| `ci.yml` → `result` (`tpetrus/ci-workflows`'s `node-ci.yml`) | the one required check: format, lint, typecheck, unit tests with the 95% coverage threshold and the build (`quality`, `build`, `max-file-size`) are never optional; the bundle-size budgets (`size`, `npm run size` with `scripts/bundles/bundleBudgets.ts`), the Lighthouse budget (`lighthouse`, `lighthouserc.json`), the sharded Playwright suite (`e2e-plan`/`e2e`/`e2e-result`) and an offline link check (`links`) must each pass or be cleanly skipped. One shared build feeds all of them, replacing this repo's former separate `size.yml`, `lighthouse.yml` and `e2e.yml` |
| `pr-checks.yml` → `pr-title` (`tpetrus/ci-workflows`'s `pr-checks.yml`) | the PR title is a Conventional Commit (see "Versioning and releases") |
| `pr-checks.yml` → `version` (`tpetrus/ci-workflows`'s `pr-checks.yml`) | `package.json` and `package-lock.json` carry the version the title calls for; docs/ci/test titles change nothing that ships |
| `security.yml` → `audit`, `dependency-review` (`tpetrus/ci-workflows`'s `security.yml`) | known-vulnerable production dependencies; risky dependencies added by a PR |
| `codeql.yml` → `analyze` (matrix per language) (`tpetrus/ci-workflows`'s `codeql.yml`) | static security analysis of the TypeScript and the workflows |
| Workers Builds (Cloudflare) | the PR builds and deploys to a preview URL |

After a merge, Cloudflare deploys `main` to production and "Smoke (production)" (`smoke.yml`) runs the `@smoke` tests
against the live site; it also runs daily. If it fails, roll back from the Cloudflare dashboard (Workers →
audio-visualizer → Deployments) or with `npx wrangler rollback`, then fix forward. Never deploy from CI.

When a gate fails:
- **Budgets** (`scripts/bundles/bundleBudgets.ts`, `lighthouserc.json`): `npm run size` names the bundle or page that
  grew and its largest files. If the growth or score drop is intended, change that one limit (or add a reasoned
  `exceptions` entry) in the same PR and say why in the PR description. Don't loosen a limit to get an unrelated change
  through. An unowned module, an import across a bundle boundary or a dev-only module in the build is fixed in the
  code, never allow-listed: `knownViolations` stays empty.
- **Visual baselines**: a deliberate UI change (including a new visualizer, which adds a settings-panel screenshot and
  changes the landing page) needs new baselines. Run the "Update visual snapshots" workflow on the PR branch from the
  Actions tab, review the committed images in the PR diff, then push any commit (an empty one is fine) so the checks run
  again; the bot's commit doesn't trigger them.
- **Dependencies**: Dependabot opens weekly grouped PRs. It never updates `three`/`@types/three` (pinned), and skips
  majors of `typescript`, `eslint`, `@eslint/js` and `@types/node` on purpose (see the comments in
  `.github/dependabot.yml`).
  Never merge a Dependabot PR with failing checks. The Playwright container image tag is now derived automatically
  from the installed `@playwright/test` version inside `tpetrus/ci-workflows`'s `node-ci.yml` and
  `update-snapshots.yml` reusable workflows, so bumping `@playwright/test` alone is enough; still regenerate the
  baselines afterward.

## Versioning and releases
The version in `package.json` (shown on the landing page) is set by automation from the PR title, and each release is
tagged and published on GitHub. Nobody edits the version by hand, and nothing is ever pushed to `main` by automation,
because every push to `main` is a production deploy.

**PR titles are Conventional Commits:** `type(scope)?!?: description`, for example `fix(audio): stop the meter leaking`.
The merge commit carries the title, so the title is also what the release notes list. Allowed types: `feat`, `fix`,
`perf`, `refactor`, `build`, `chore`, `revert`, `style`, `docs`, `ci`, `test`. The `pr-title` check enforces it.

| Title | Bump |
|---|---|
| any type with `!` before the colon (`feat!:`, `fix(api)!:`) | major |
| `feat` | minor |
| `fix`, `perf`, `refactor`, `build`, `chore`, `revert`, `style` | patch |
| `docs`, `ci`, `test` | none: the version must equal the base branch's |

It is plain semver, including the prerelease: `0.1.0-beta` plus a patch (or a `feat`) is `0.1.0`, and plus a `!` is
`1.0.0`. A `docs`, `ci` or `test` PR must not change anything that ships (`app/**`, `public/**`, `vite.config.ts`,
`react-router.config.ts`, `wrangler.jsonc`, or the `dependencies`/`devDependencies` of `package.json`); the `version`
check fails and asks for a releasing type instead. Dependabot titles are `build(deps): …` / `build(deps-dev): …` and
`ci(deps): …` (configured in `.github/dependabot.yml`), so npm bumps release a patch and action bumps release nothing.

**What the version bot does** (`version-bump.yml` here is a thin caller of `tpetrus/ci-workflows`'s `version-bump.yml`
reusable workflow, which does the work below as a GitHub App so its pushes re-run the checks):
- On every PR event (opened, edited, synchronize, reopened) for a same-repo PR, it computes the expected version from the
  base branch's `package.json` and the title. If the head differs, it commits `chore: set version to X.Y.Z` to the PR
  branch, editing only the version lines of `package.json` and `package-lock.json`. It checks out the base branch for its
  scripts and never runs anything from the PR branch (it runs with secrets under `pull_request_target`).
- On every push to `main`, it merges `main` into each open same-repo PR branch and re-derives the version, since the
  expected version depends on `main`'s current one. A conflict confined to the version lines is resolved by taking
  `main`'s side; any other conflict aborts the merge, leaves one comment on the PR and skips it.
- `pr-checks.yml` (`pr-title`, `version`) then verifies the result. If the bot is down, run
  `npx --yes --package=github:tpetrus/ci-workflows#vX.Y.Z ci-tools release write-version <version>` yourself (`vX.Y.Z` is the ci-workflows tag `.github/workflows/` currently pins); the failing check
  names the exact version.

**What `release.yml` does:** on every push to `main`, if the tag `v<package.json version>` does not exist, it builds the
release notes from the PR titles merged since the previous tag (Features / Fixes / Performance / Other; docs, ci and test
are left out), creates the tag and a GitHub Release (a pre-release while the version has a prerelease part), and
otherwise exits. To replace the generated notes for a release, add `.github/release-notes/v<version>.md` in the PR.

**One-time setup** (repository admin):
1. Create a GitHub App (Settings → Developer settings → GitHub Apps) with repository permissions Contents: read and
   write, Issues: read and write (the shared `sync-prs` job requests `permission-issues: write`; without it the job
   fails with `The permissions requested are not granted to this installation.`), Pull requests: read and write,
   Workflows: read and write (so merging `main` into a branch that touches workflow files can be pushed), Metadata: read. No webhook is needed. Install it on this repository only.
2. Add its App ID as the secret `RELEASE_APP_ID` and a generated private key as `RELEASE_APP_PRIVATE_KEY`, in both
   Settings → Secrets → Actions and Settings → Secrets → Dependabot (Dependabot-triggered runs read only the latter).
3. In the `main` ruleset, require the `pr-title` and `version` checks and require branches to be up to date before
   merging.

## Testing
Specs sit next to the file they test (`foo.ts` -> `foo.test.ts`). `npm run test:coverage` enforces 95% for lines,
statements, functions and branches over `app/**` (`vitest.config.ts`); keep it green, and write specs rather than
excluding files. Specs run in node by default; DOM specs start with `// @vitest-environment jsdom`. The shared fakes in
`app/test/` (Web Audio, media devices, the three.js renderer, ResizeObserver, injected engine and tracker,
`renderWithProviders`) replace ad-hoc mocks. Some rhythm specs use `it.fails` to record known tracker weaknesses;
fixing one makes its test fail until `.fails` is removed. See "Testing" in `docs/agents/conventions.md`.

End-to-end specs live in `e2e/` and read the visualizer list from `app/features/landing/visualizations.ts`, so a new
visualizer is covered without editing them. Use the fixtures in `e2e/fixtures.ts` (they fail a test on any page error,
console error or WebGL-context warning) and the helpers in `e2e/visualizers.ts`. App code must never import from `e2e/`
(lint enforces it). Tag tests that are safe to run against production, with no audio fixture, `@smoke`. See "End-to-end
tests" in `docs/agents/conventions.md`.

## Known gaps (don't copy, don't build on)
- **`npm install` on Windows can break the lockfile for Linux.** It drops the bundled
  `@tailwindcss/oxide-wasm32-wasi/node_modules/@emnapi/*` entries, so `npm ci` fails on Linux ("Missing: … from lock
  file"). Every workflow runs the lockfile check (via `tpetrus/ci-workflows`'s `actions/setup` composite action) before
  `npm ci`, so CI fails early with the fix printed. To check locally after an install on Windows, run
  `npx --yes --package=github:tpetrus/ci-workflows#vX.Y.Z ci-tools check-lockfile` (`vX.Y.Z` is the ci-workflows tag
  `.github/workflows/` currently pins).
  To repair, take `main`'s copy (`git checkout origin/main -- package-lock.json`) and redo the install, or install on
  Linux/WSL.
- **E2E runs one worker per job.** Software WebGL is CPU-bound, so on a 4-vCPU runner more workers made tests time out
  (measured; see the comment on `workers` in `playwright.config.ts`). Each worker gets its own copy of the fake-microphone
  file (`e2e/fixtures.ts`), which avoids the getUserMedia hang that sharing one file caused on Windows.
