// Plays a local track through a visualizer in a real browser and records the telemetry the app exposes in dev mode.
// Run it with `npm run debug:viz -- --help`. Not part of the app bundle: nothing under app/ imports this file.

import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { STROBE_KEY } from '../../app/features/visualizers/dancing-character/strobePreference';
import { summarizeTelemetry } from '../../app/features/audio/devTelemetrySummary';
import { formatCsv, parseCsv } from './csv';
import { VISUALIZATIONS } from '../../app/features/landing/visualizations';
import { causeNote, createLineCollector, type LineCollector } from './output';
import { chooseReference, listAudioFiles, parseArgs, playFolderName, scheduleShots, sidecarName, USAGE } from './args';
import { dancerMarksLines } from './dancerMarks';
import { parseBpmSidecar, summarizeTempo } from './tempoReport';
import { createPlaybackStart } from './playbackStart';
import { deadColumnWarnings, findTarget, resolveRequest, type TargetKind } from './targets';

const SERVER_TIMEOUT_MS = 60_000;
const PLAYBACK_TIMEOUT_MS = 30_000;
const POLL_MS = 50;
// The recorder keeps rows past the requested end so the last frames of the range are never cut off.
const CAPACITY_MARGIN_SECONDS = 5;
// The recorder holds capacitySeconds * 120 rows (contract C2), sized for 120 Hz. Asking for 2.5x the seconds leaves
// room for a 240 Hz display plus slack, so headed runs on 144/165/240 Hz screens do not overflow.
const CAPACITY_FACTOR = 2.5;
const SERVER_LOG_LINES = 20;
// Longest partial line kept between chunks, so a server that never prints a newline cannot grow memory.
const PARTIAL_LINE_CHARS = 500;
const NOTE_CHARS = 200;
// The recorder's default capacity is 600 s and a longer snapshot is large over CDP; longer tracks are recorded in parts.
const MAX_SECONDS = 600;
// Playback counts as stalled when its position has not moved for this long. Screenshots do not count against it.
const STALL_MS = 15_000;
// A replay counts as started once the position is back below this many seconds. Tracks start at 0, so this only has to
// be larger than the delay between the new playback starting and the next poll.
const RESTART_WITHIN_SECONDS = 2;
// How long a signal waits for the browser to close before exiting anyway.
const SIGNAL_CLEANUP_MS = 5_000;

class UserError extends Error {}

// Set by a signal handler. Closing the browser then makes in-flight page calls throw, which is not a real failure.
let signalExitCode: number | undefined;

function fail(reason: string): never {
    process.stderr.write(`${reason}\n`);
    process.exit(1);
}

function sleep(ms: number): Promise<void> {
    return new Promise((done) => setTimeout(done, ms));
}

function freePort(): Promise<number> {
    return new Promise((done, reject) => {
        const server = createServer();
        server.once('error', reject);
        server.listen(0, () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : 0;
            server.close(() => done(port));
        });
    });
}

// Stops the dev server and anything it started. On Windows a plain kill leaves the children behind.
function killTree(child: ChildProcess): void {
    if (child.pid === undefined || child.exitCode !== null) return;
    if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
        child.kill('SIGTERM');
    }
}

// Keeps the last few lines the dev server printed. Reading the pipes also stops it blocking on a full buffer.
function captureLines(child: ChildProcess): LineCollector {
    const collector = createLineCollector(SERVER_LOG_LINES, PARTIAL_LINE_CHARS);
    [child.stdout, child.stderr].forEach((stream, channel) => {
        stream?.setEncoding('utf8');
        stream?.on('data', (chunk: string) => collector.push(chunk, channel));
        stream?.on('end', () => collector.end(channel));
    });
    return collector;
}

async function waitForServer(url: string, server: ChildProcess, output: LineCollector): Promise<void> {
    const deadline = Date.now() + SERVER_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (server.exitCode !== null) {
            throw new UserError(`The dev server exited before it answered.${causeNote(output.lines(), NOTE_CHARS)}`);
        }
        try {
            const response = await fetch(url);
            if (response.ok) return;
        } catch {
            // Not listening yet.
        }
        await sleep(250);
    }
    throw new UserError(
        `The dev server did not answer within ${SERVER_TIMEOUT_MS / 1000} s.${causeNote(output.lines(), NOTE_CHARS)}`,
    );
}

function num(value: number): string {
    return String(Math.round(value * 100) / 100);
}

// Collects the first console error or uncaught error of the page. A lab concept is a prototype under work, so a run
// whose numbers look fine but that threw on the way must not pass. Nothing is ignored.
function watchPageErrors(page: Page): () => string | undefined {
    let first: string | undefined;
    page.on('console', (message) => {
        if (message.type() !== 'error') return;
        // A failed request's message does not say which resource it was; the location does.
        const { url } = message.location();
        first ??= `${message.text().split('\n')[0]}${url ? ` (${url})` : ''}`;
    });
    page.on('pageerror', (error) => {
        first ??= error.message.split('\n')[0];
    });
    return () => (first === undefined ? undefined : `The lab page logged an error: ${first}`);
}

interface PlayOptions {
    viz: string;
    kind: TargetKind;
    track: string;
    requestedSeconds: number | undefined;
    from: number;
    shots: readonly number[];
    reference: number | undefined;
    // Path of the track's `.beats.json` ground truth, when it has one.
    beatsSidecar: string | undefined;
    play: number;
    plays: number;
    noNormalize: boolean;
    // The visualizer this page's first play was on, set on the play that follows it after --then.
    after: string | undefined;
    // The visualizer this page moves to next, set on the first play of a --then run.
    then: string | undefined;
    // Seconds waited between the navigation and choosing the track again, set on the follow play of a --then run.
    settle: number;
    // The settings-panel checkboxes clicked on this visualizer before the recording (--toggle).
    toggles: readonly string[];
    // The character chosen before this recording, if any (--character, first visualizer only).
    character: string | undefined;
}

// Opens another visualizer without reloading the page: to the landing page, then the visualizer's own card, as a
// user would. A window marker set beforehand proves the page and its audio engine survived, because a reload would
// silently turn the run into two fresh page loads and defeat the order check it exists for.
async function navigateTo(page: Page, origin: string, name: string): Promise<void> {
    const path = findTarget(name)?.path;
    const title = VISUALIZATIONS.find((visualization) => visualization.to === path)?.title;
    if (title === undefined) throw new UserError(`Unknown visualizer "${name}".`);
    const marker = Math.random().toString(36).slice(2);
    await page.evaluate((value) => {
        (window as unknown as { __orderMarker?: string }).__orderMarker = value;
    }, marker);
    // The first load was a direct URL, so the history has no landing page to go back to. Pushing "/" and raising the
    // event the browser raises on back/forward makes the router navigate there itself, without a document load.
    await page.evaluate(() => {
        window.history.pushState(null, '', '/');
        window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await page.waitForURL(`${origin}/`);
    await page.getByRole('link', { name: title, exact: true }).click();
    await page.waitForURL(`${origin}/${name}`);
    const kept = await page.evaluate(
        (value) => (window as unknown as { __orderMarker?: string }).__orderMarker === value,
        marker,
    );
    if (!kept) throw new UserError(`The page reloaded while navigating to ${name}.`);
}

// Waits for the playback to start, or throws the dialog's one-line failure. With `restartedFrom` it also needs the
// position to be back near 0, so the old playback that keeps running until the new file decodes does not count.
async function waitForPlaybackStart(page: Page, restartedFrom: number | undefined): Promise<void> {
    const startDeadline = Date.now() + PLAYBACK_TIMEOUT_MS;
    const started = createPlaybackStart(restartedFrom, RESTART_WITHIN_SECONDS);
    for (;;) {
        const position = await page.evaluate(() => window.__vizTelemetry?.playback()?.position ?? null);
        if (position !== null && started.observe(position)) return;
        const alert = page.getByRole('alert');
        if (await alert.count()) throw new UserError((await alert.first().innerText()).trim().split('\n')[0]);
        if (Date.now() > startDeadline) {
            throw new UserError(`Playback did not start within ${PLAYBACK_TIMEOUT_MS / 1000} s.`);
        }
        await sleep(100);
    }
}

// The source dialog stays open after a source starts; close it so screenshots show the scene alone.
async function closeSourceDialog(page: Page): Promise<void> {
    const done = page.getByRole('button', { name: 'Done' });
    if (await done.count()) await done.first().click();
}

// Chooses the track again from the visualizer page, as a user would: open the settings panel, then "Audio settings",
// then "Choose a different source" in the dialog, then pick the file. A track that already ended has no source, so the
// dialog opens straight on the chooser and that button is absent; both cases are handled.
async function chooseTrackAgain(page: Page, trackPath: string, previousPosition: number): Promise<void> {
    const dialog = page.getByRole('dialog', { name: 'Audio source' });
    const settings = page.getByRole('button', { name: '☰ Settings' });
    const audioSettings = page.getByRole('button', { name: 'Audio settings' });
    // Just after a navigation (debug:viz --then) the page may not have rendered yet, so checking for the dialog at once
    // would miss a source chooser that opens a moment later and then wait for a settings button that never appears.
    await dialog.or(settings).or(audioSettings).first().waitFor({ state: 'visible' });
    let openedPanel = false;
    if (!(await dialog.count())) {
        if (await settings.count()) {
            await settings.click();
            openedPanel = true;
        }
        await page.getByRole('button', { name: 'Audio settings' }).click();
    }
    const another = dialog.getByRole('button', { name: 'Choose a different source' });
    if (await another.count()) await another.click();
    await dialog.getByLabel('Audio file').setInputFiles(trackPath);
    await waitForPlaybackStart(page, previousPosition);
    await closeSourceDialog(page);
    // Put the panel back so the scene is framed as it was on the first play.
    if (openedPanel) {
        const close = page.getByRole('button', { name: '✕ Close' });
        if (await close.count()) await close.click();
    }
}

// Clicks each named checkbox of the settings panel once, as a user would: open the panel if it is closed, click, then
// put the panel back. Run once the track plays, because the visualizer and its panel only render with a source. A
// label that is not on this visualizer's panel is an error rather than a silent no-op, so a typo cannot record the
// wrong mode.
async function applyToggles(page: Page, toggles: readonly string[]): Promise<void> {
    if (toggles.length === 0) return;
    await closeSourceDialog(page);
    const settings = page.getByRole('button', { name: '☰ Settings' });
    let openedPanel = false;
    if (await settings.count()) {
        await settings.click();
        openedPanel = true;
    }
    for (const label of toggles) {
        const box = page.getByLabel(label, { exact: true });
        // The panel can take a moment to render under a heavy scene, so give the control time before calling it missing.
        await box
            .first()
            .waitFor({ state: 'attached', timeout: 5000 })
            .catch(() => undefined);
        if (!(await box.count())) throw new UserError(`No setting labeled "${label}" on this visualizer.`);
        // Only the first panel section starts open; a checkbox in a closed one cannot be clicked until it is opened.
        const section = box.first().locator('xpath=ancestor::details[1]');
        if ((await section.count()) && !(await section.evaluate((element) => (element as HTMLDetailsElement).open))) {
            await section.locator('summary').first().click();
        }
        await box.first().click();
    }
    if (openedPanel) {
        const close = page.getByRole('button', { name: '✕ Close' });
        if (await close.count()) await close.click();
    }
}

// Picks a character in the dancing-character visualizer's Character select, as a user would, then waits for the swap:
// the select must hold the value again after a settle (a character that fails to load puts the default back) and the
// page must not have logged an error meanwhile. An absent select or option is an error, so a wrong --viz is caught.
async function applyCharacter(page: Page, character: string | undefined): Promise<void> {
    if (character === undefined) return;
    await closeSourceDialog(page);
    const settings = page.getByRole('button', { name: '☰ Settings' });
    let openedPanel = false;
    if (await settings.count()) {
        await settings.click();
        openedPanel = true;
    }
    const select = page.getByLabel('Character', { exact: true });
    // The panel renders after the click, so give the select a moment to appear before calling it absent.
    await select
        .first()
        .waitFor({ state: 'attached', timeout: 5000 })
        .catch(() => undefined);
    if (!(await select.count()))
        throw new UserError('No "Character" setting on this visualizer; use --viz dancing-character.');
    const values = await select
        .first()
        .getByRole('option')
        .evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value));
    if (!values.includes(character)) {
        throw new UserError(`No character "${character}"; the Character select offers ${values.join(', ')}.`);
    }
    const errors: string[] = [];
    const onError = (message: { type(): string; text(): string }) => {
        if (message.type() === 'error') errors.push(message.text());
    };
    page.on('console', onError);
    await select.first().selectOption(character);
    // Long enough for the files to load and the swap to happen, the same wait the end-to-end spec uses.
    await sleep(1500);
    page.off('console', onError);
    if (errors.length > 0) throw new UserError(`Choosing character "${character}" logged an error: ${errors[0]}`);
    const chosen = await select.first().inputValue();
    if (chosen !== character)
        throw new UserError(`Character "${character}" did not load; the select went back to "${chosen}".`);
    if (openedPanel) {
        const close = page.getByRole('button', { name: '✕ Close' });
        if (await close.count()) await close.click();
    }
}

// Records one play of the track that is already running: resets the recorder, waits for the range to be played, then
// writes the CSV and prints the summary. Returns the last playback position seen.
async function recordPlay(page: Page, options: PlayOptions): Promise<number> {
    const {
        viz,
        kind,
        track,
        requestedSeconds,
        from,
        shots,
        reference,
        beatsSidecar,
        play,
        plays,
        noNormalize,
        after,
        then,
        settle,
        toggles,
        character,
    } = options;
    await closeSourceDialog(page);

    const duration = await page.evaluate(() => window.__vizTelemetry?.playback()?.duration ?? 0);
    const available = Math.max(0, duration - from);
    if (available <= 0) throw new UserError(`--from ${from} is past the end of the track (${num(duration)} s).`);
    // Judged against the track: a long --seconds on a short track still just means "to the end" (clamped below).
    if (requestedSeconds !== undefined && Math.min(requestedSeconds, available) > MAX_SECONDS) {
        throw new UserError(
            `--seconds is capped at ${MAX_SECONDS} (10 minutes); record a long track in parts with --from.`,
        );
    }
    const seconds = Math.min(requestedSeconds ?? available, available, MAX_SECONDS);
    const end = from + seconds;
    const clamped = requestedSeconds !== undefined && requestedSeconds > available;
    const capped = requestedSeconds === undefined && available > MAX_SECONDS;
    const { due, skipped } = scheduleShots(shots, end);

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outDir = resolve('.debug-out', playFolderName(viz, track, stamp, play, plays));
    mkdirSync(outDir, { recursive: true });
    // The folder keeps its own copy of the reference so debug:summary can judge it later without the music folder.
    if (reference !== undefined) writeFileSync(join(outDir, 'track.bpm'), `${reference}\n`);
    // What was switched for this run, read back by debug:summary so recordings can be told apart.
    writeFileSync(
        join(outDir, 'options.json'),
        JSON.stringify({
            viz,
            track,
            from,
            noNormalize,
            ...(then === undefined ? {} : { then }),
            ...(after === undefined ? {} : { after }),
            ...(settle > 0 ? { settle } : {}),
            ...(toggles.length > 0 ? { toggles } : {}),
            ...(character !== undefined ? { character } : {}),
        }) + '\n',
    );
    // The same for ground-truth beats, so debug:summary can print the alignment report.
    if (beatsSidecar !== undefined) copyFileSync(beatsSidecar, join(outDir, 'track.beats.json'));

    // At 0 the track has only just begun. Seeking back to it would feed the tracker a discontinuity of a different
    // length on every run, so only the recorder is reset and the first row's t is slightly above 0.
    await page.evaluate(
        ([start, capacity]) => {
            if (start > 0) window.__vizTelemetry?.seek(start);
            window.__vizTelemetry?.reset(capacity);
        },
        [from, (seconds + CAPACITY_MARGIN_SECONDS) * CAPACITY_FACTOR],
    );

    const pending = [...due];
    const taken: string[] = [];
    // A stalled player (paused tab, throttled clock) would otherwise poll forever. The check is on progress rather
    // than a wall-clock budget, so slow screenshots on software WebGL cannot make a healthy run look stalled.
    let lastPosition = from;
    let lastAdvance = Date.now();
    for (;;) {
        const playback = await page.evaluate(() => window.__vizTelemetry?.playback() ?? null);
        if (!playback) break;
        if (playback.position !== lastPosition) {
            lastPosition = playback.position;
            lastAdvance = Date.now();
        }
        while (pending.length && playback.position >= pending[0]) {
            const name = `shot-${pending.shift()}.png`;
            await page.screenshot({ path: join(outDir, name) });
            taken.push(name);
            // Time spent taking the screenshot is not the player stalling.
            lastAdvance = Date.now();
        }
        if (playback.position >= end || playback.ended) break;
        if (Date.now() - lastAdvance > STALL_MS) {
            throw new UserError(
                `Playback stalled: position did not advance for ${STALL_MS / 1000} s; last position ${num(lastPosition)} s.`,
            );
        }
        await sleep(POLL_MS);
    }
    // A track that ended before a shot time passed still owes the shots it never reached.
    skipped.push(...pending);

    const snapshot = await page.evaluate(() => {
        const hook = window.__vizTelemetry;
        return hook
            ? {
                  columns: hook.columns,
                  data: Array.from(hook.snapshot()),
                  rowCount: hook.rowCount,
                  overflowed: hook.overflowed,
              }
            : undefined;
    });
    if (!snapshot || snapshot.rowCount === 0) throw new UserError('No telemetry rows were recorded.');

    // Once the track ends the engine drops its graph and the clock column falls back to 0, so rows after the first
    // step backward in time are not part of the playback and would skew the summary.
    const stride = snapshot.columns.length;
    let rowCount = 1;
    while (rowCount < snapshot.rowCount && snapshot.data[rowCount * stride] >= snapshot.data[(rowCount - 1) * stride]) {
        rowCount++;
    }
    const csv = formatCsv(snapshot.columns, snapshot.data, rowCount);
    writeFileSync(join(outDir, 'telemetry.csv'), csv);

    const table = parseCsv(csv);
    const span = table.rows[table.rows.length - 1][0] - table.rows[0][0];
    const fps = span > 0 ? (table.rows.length - 1) / span : 0;

    const clampNote = clamped
        ? ` (clamped from ${requestedSeconds}; track is ${num(duration)} s)`
        : capped
          ? ` (capped at ${MAX_SECONDS}; ${num(available)} s remain, record the rest with --from)`
          : '';
    const playNote = plays > 1 ? ` play=${play}/${plays}` : '';
    console.log(`Run: viz=${viz} track=${track}${playNote} from=${num(from)} s seconds=${num(seconds)}${clampNote}`);
    if (noNormalize) console.log('Options: volume normalization off (--no-normalize)');
    if (character !== undefined) console.log(`Options: character ${character} (--character)`);
    if (toggles.length > 0) console.log(`Options: toggled ${toggles.join(', ')} (--toggle)`);
    console.log(`Rows: ${rowCount}, measured mean fps: ${num(fps)}`);
    if (snapshot.overflowed)
        console.log('Warning: the recorder filled up and stopped; the tail of the run is missing from the CSV.');
    if (taken.length) console.log(`Shots: ${taken.join(', ')}`);
    if (skipped.length) console.log(`Skipped shots past the end of the range: ${skipped.join(', ')}`);
    console.log(`Output: ${outDir}`);
    console.log(summarizeTelemetry(table, { maxLines: 20 }).join('\n'));
    console.log(summarizeTempo(table, { referenceBpm: reference }).join('\n'));
    for (const line of dancerMarksLines(table)) console.log(line);
    if (kind === 'lab') for (const line of deadColumnWarnings(table)) console.log(line);
    return lastPosition;
}

async function main(): Promise<void> {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.kind === 'help') {
        console.log(`${USAGE}\n\nPlays the track through the visualizer and records telemetry into .debug-out/.`);
        return;
    }
    if (parsed.kind === 'error') fail(parsed.message);
    const {
        dir,
        track,
        viz,
        seconds: requestedSeconds,
        from,
        shots,
        reselect,
        then,
        settle,
        headless,
        noNormalize,
        toggles,
        character,
    } = parsed.args;

    // Validate everything that needs no browser first, so a typo costs nothing.
    const dirPath = resolve(dir);
    if (!existsSync(dirPath) || !statSync(dirPath).isDirectory()) fail(`Folder not found: ${dir}`);
    if (readdirSync(dirPath).length === 0) fail(`Folder is empty: ${dir}`);
    const audioFiles = listAudioFiles(dirPath);
    if (!audioFiles.includes(track)) {
        fail(
            `Unknown track "${track}". Audio files in ${dir}: ${audioFiles.length ? audioFiles.join(', ') : '(none)'}`,
        );
    }
    const target = resolveRequest({ viz, then, reselect, character });
    if (typeof target === 'string') fail(target);

    // A sidecar beside the track gives the tempo the report is judged against. A bad one is a warning, not an error.
    const trackPath = join(dirPath, track);
    const sidecarPath = join(dirPath, sidecarName(track));
    const sidecar = existsSync(sidecarPath)
        ? chooseReference(undefined, readFileSync(sidecarPath, 'utf8'), sidecarName(track), parseBpmSidecar)
        : { bpm: undefined, warning: undefined };
    if (sidecar.warning) console.log(sidecar.warning);
    const reference = sidecar.bpm;
    // Ground-truth beats sit beside the track as `<name>.beats.json`; the folder keeps a copy for debug:summary.
    const beatsPath = join(dirPath, `${sidecarName(track).replace(/\.bpm$/, '')}.beats.json`);
    const beatsSidecar = existsSync(beatsPath) ? beatsPath : undefined;

    const port = await freePort();
    const origin = `http://localhost:${port}`;
    let server: ChildProcess | undefined;
    let browser: Browser | undefined;
    // Memoized so every caller (the finally and a signal handler) awaits the same run; a boolean guard let the second
    // caller return early and the process exit before the server was killed.
    let cleanupRun: Promise<void> | undefined;
    const cleanup = (): Promise<void> => {
        cleanupRun ??= (async () => {
            // The server goes first because it is the one thing that outlives this process; each step has its own
            // try so a failure in one never skips the other.
            try {
                if (server) killTree(server);
            } catch {
                // Nothing more can be done for a server that will not die.
            }
            try {
                await browser?.close();
            } catch {
                // Already closed.
            }
        })();
        return cleanupRun;
    };
    for (const [signal, code] of [
        ['SIGINT', 130],
        ['SIGTERM', 143],
    ] as const) {
        process.on(signal, () => {
            // A second signal means the user gave up waiting: kill the server tree synchronously and leave now.
            if (signalExitCode !== undefined) {
                if (server) killTree(server);
                process.exit(code);
            }
            signalExitCode = code;
            // browser.close() has no timeout, so a hung Chromium must not be able to block the exit.
            void Promise.race([cleanup(), sleep(SIGNAL_CLEANUP_MS)]).finally(() => process.exit(code));
        });
    }

    // Set once a lab page is open; says nothing for a landing visualizer, whose runs do not judge page errors.
    let pageError: () => string | undefined = () => undefined;
    try {
        server = spawn(
            process.execPath,
            [resolve('node_modules/@react-router/dev/bin.cjs'), 'dev', '--port', String(port), '--strictPort'],
            { stdio: ['ignore', 'pipe', 'pipe'] },
        );
        const serverLines = captureLines(server);
        // Without a listener a failed spawn would surface as an uncaught exception instead of the one-line error.
        server.on('error', (error) => serverLines.push(`spawn failed: ${error.message}\n`, 2));
        await waitForServer(origin, server, serverLines);

        browser = await chromium.launch({
            headless,
            // The full Chromium build in new headless mode keeps GPU rendering. The default headless shell draws WebGL
            // in software, which is too slow here for the frame rate the telemetry should reflect.
            channel: headless ? 'chromium' : undefined,
            args: ['--autoplay-policy=no-user-gesture-required'],
        });
        const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
        // Answered, so the dancer's strobe question never covers the page.
        await page.addInitScript((key) => localStorage.setItem(key, 'false'), STROBE_KEY);
        if (target.kind === 'lab') pageError = watchPageErrors(page);
        await page.goto(`${origin}${target.path}`);
        // The context is new, so its storage starts empty and the engine's saved setting dies with it: nothing of the
        // developer's own browser profile is touched. The hook exists once the recorder has attached.
        if (noNormalize) {
            await page.waitForFunction(() => window.__vizTelemetry !== undefined);
            await page.evaluate(() => window.__vizTelemetry?.setNormalize(false));
        }

        let lastPosition = 0;
        // --then is one more play, on the second visualizer, in the same page.
        const plays = then === undefined ? reselect : 2;
        for (let play = 1; play <= plays; play++) {
            if (play === 2 && then !== undefined) {
                await navigateTo(page, origin, then);
                // Lets the new scene build and its model parse before the track starts, so that work does not overlap the
                // volume normalization's first second.
                if (settle > 0) await sleep(settle * 1000);
                await chooseTrackAgain(page, trackPath, lastPosition);
            } else if (play === 1) {
                await page.getByLabel('Audio file').setInputFiles(trackPath);
                await waitForPlaybackStart(page, undefined);
            } else {
                // Choose the track again the way a user would; the old playback restarts from 0.
                await chooseTrackAgain(page, trackPath, lastPosition);
            }
            // The first play and a --then play each start on a freshly mounted visualizer with its default controls;
            // a reselect keeps the page, and its controls, as they were.
            if (play === 1 || then !== undefined) await applyToggles(page, toggles);
            // Only the first visualizer is the one --character names; a --then visualizer keeps its own default.
            if (play === 1) await applyCharacter(page, character);
            lastPosition = await recordPlay(page, {
                viz: play === 2 && then !== undefined ? then : viz,
                // --then only runs between landing visualizers, so both plays are the kind of --viz.
                kind: target.kind,
                track,
                requestedSeconds,
                from,
                shots,
                reference,
                beatsSidecar,
                play,
                plays,
                noNormalize,
                after: play === 2 && then !== undefined ? viz : undefined,
                then: play === 1 ? then : undefined,
                settle: play === 2 && then !== undefined ? settle : 0,
                toggles,
                character: play === 1 ? character : undefined,
            });
        }
        // Thrown after the recording, so its CSV is already written.
        const logged = pageError();
        if (logged !== undefined) throw new UserError(logged);
    } catch (error) {
        // A broken concept can also show up as a run that stalls or records nothing; the page error is then the cause,
        // so it is what gets reported.
        const logged = pageError();
        if (logged === undefined) throw error;
        throw new UserError(logged);
    } finally {
        await cleanup();
    }
}

main().then(
    () => process.exit(0),
    (error: unknown) => {
        // The signal handler exits with its own code once cleanup finishes; stay quiet until then.
        if (signalExitCode !== undefined) return;
        fail(error instanceof Error ? error.message.split('\n')[0] : String(error));
    },
);
