// Lets a person tap along to a local track (Space) and writes the taps as a ground-truth beat sidecar. Run it with
// `npm run tap:beats` for usage. Dev only; nothing under app/ imports this file.
//
// The server and browser launch helpers below are copies of the small ones in scripts/debug-visualizer/run.ts, which
// cannot be imported because that file runs its CLI on import. The pure helpers (track lookup, tempo sidecar parsing,
// line collection) are imported from there.

import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { STROBE_KEY } from '../../app/features/visualizers/dancing-character/strobePreference';
import { VISUALIZATIONS } from '../../app/features/landing/visualizations';
import { parseBeatSidecar } from '../../app/features/rhythm/eval/sidecar';
import { listAudioFiles } from '../debug-visualizer/args';
import { causeNote, createLineCollector, type LineCollector } from '../debug-visualizer/output';
import { parseBpmSidecar } from '../debug-visualizer/tempoReport';
import { parseBassSidecar } from '../ground-truth/bassSidecar';
import { readWav } from '../rhythm-tools/wav';
import { parseTapArgs, type TapMode, USAGE } from './args';
import { bassSidecarName, pickBpm } from './bassMerge';
import { parseTapEvents, runBassPass, saveTapEvents, type TapEventsRecord } from './bassReplay';
import type { KeyEvent } from './bassPass';
import { calibrate, parseCalibration } from './calibration';
import { beatsSidecarName, buildTappedSidecar } from './sidecar';
import { cleanTaps } from './taps';

const SERVER_TIMEOUT_MS = 60_000;
const PLAYBACK_TIMEOUT_MS = 30_000;
const POLL_MS = 50;
const SERVER_LOG_LINES = 20;
const PARTIAL_LINE_CHARS = 500;
const NOTE_CHARS = 200;
const SIGNAL_CLEANUP_MS = 5_000;
const CALIBRATION_FILE = 'tap-calibration.json';
// Key codes the recorder reports, by the names bassPass.ts expects.
const KEY_NAMES: Record<string, string> = {
    Space: 'space',
    KeyK: 'k',
    KeyB: 'b',
    Digit1: '1',
    Digit2: '2',
    Digit3: '3',
    Digit4: '4',
};
const BANNERS: Record<TapMode, string> = {
    beats: 'Tap SPACE on every beat',
    kick: 'Tap SPACE on every kick',
    bass: 'Tap SPACE on every bass note',
    span: 'K: kick-absent on/off, B: bass-absent on/off, 1 groove 2 breakdown 3 build 4 drop',
};

class UserError extends Error {}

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
    throw new UserError(`The dev server did not answer within ${SERVER_TIMEOUT_MS / 1000} s.`);
}

// Waits for the playback to start, or throws the dialog's one-line failure.
async function waitForPlaybackStart(page: Page): Promise<void> {
    const deadline = Date.now() + PLAYBACK_TIMEOUT_MS;
    for (;;) {
        const position = await page.evaluate(() => window.__vizTelemetry?.playback()?.position ?? null);
        if (position !== null) return;
        const alert = page.getByRole('alert');
        if (await alert.count()) throw new UserError((await alert.first().innerText()).trim().split('\n')[0]);
        if (Date.now() > deadline)
            throw new UserError(`Playback did not start within ${PLAYBACK_TIMEOUT_MS / 1000} s.`);
        await sleep(100);
    }
}

// Installed before any page script runs. It reads the playback position at the instant of the key press, in the page,
// so the polling delay of this process never enters the taps. Auto-repeat is ignored; Enter or Escape ends the run.
function installTapRecorder(keyNames: Record<string, string>): void {
    const state = { taps: [] as number[], events: [] as { key: string; t: number }[], done: false };
    (window as unknown as { __tapAlong: typeof state }).__tapAlong = state;
    window.addEventListener(
        'keydown',
        (event) => {
            if (event.repeat) return;
            if (event.code === 'Enter' || event.code === 'Escape') {
                state.done = true;
                return;
            }
            const key = keyNames[event.code];
            if (key === undefined) return;
            // A focused button would otherwise be clicked by the space bar.
            event.preventDefault();
            const playback = window.__vizTelemetry?.playback();
            if (playback && !playback.ended) {
                state.events.push({ key, t: playback.position });
                if (key === 'space') state.taps.push(playback.position);
            }
        },
        true,
    );
}

// Plays the track and returns the raw taps (seconds) once it ends or the user presses Enter or Escape.
async function recordTaps(page: Page): Promise<{ events: KeyEvent[]; duration: number }> {
    let duration = 0;
    let lastPosition = -1;
    let lastAdvance = Date.now();
    for (;;) {
        const state = await page.evaluate(() => ({
            playback: window.__vizTelemetry?.playback() ?? null,
            done: (window as unknown as { __tapAlong: { done: boolean } }).__tapAlong.done,
        }));
        if (state.playback) duration = state.playback.duration;
        if (state.done || !state.playback || state.playback.ended) break;
        if (state.playback.position !== lastPosition) {
            lastPosition = state.playback.position;
            lastAdvance = Date.now();
        } else if (Date.now() - lastAdvance > 15_000) {
            throw new UserError('Playback stalled: the position did not advance for 15 s.');
        }
        await sleep(POLL_MS);
    }
    const events = await page.evaluate(
        () => (window as unknown as { __tapAlong: { events: KeyEvent[] } }).__tapAlong.events,
    );
    return { events, duration };
}

// Merges a saved key log into the folder's .bass.json exactly as the live run would, with no browser and no playback.
function replayEvents(dir: string, replayFile: string, force: boolean): void {
    const dirPath = resolve(dir);
    if (!existsSync(dirPath) || !statSync(dirPath).isDirectory()) fail(`Folder not found: ${dir}`);
    if (!existsSync(replayFile)) fail(`Events file not found: ${replayFile}`);
    let record: TapEventsRecord;
    try {
        record = parseTapEvents(readFileSync(replayFile, 'utf8'));
    } catch (error) {
        return fail((error as Error).message);
    }
    const bassPath = join(dirPath, bassSidecarName(record.track));
    let existing: ReturnType<typeof parseBassSidecar> | undefined;
    // Read rather than check first: a check then a read leaves a window in which the file can change between them.
    if (!force) {
        let text: string | undefined;
        try {
            text = readFileSync(bassPath, 'utf8');
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
        if (text !== undefined)
            try {
                existing = parseBassSidecar(text);
            } catch (error) {
                fail(
                    `${bassSidecarName(record.track)} is not a valid .bass.json (${(error as Error).message}); fix it or pass --force.`,
                );
            }
    }
    const trackPath = join(dirPath, record.track);
    if ((record.snap || record.mode === 'bass') && !existsSync(trackPath)) {
        fail(`--snap and bass pitch need the track: ${record.track} is not in ${dir}.`);
    }
    const wav = record.snap || record.mode === 'bass' ? readWav(readFileSync(trackPath)) : undefined;
    try {
        const result = runBassPass({ record, existing, wav });
        writeFileSync(bassPath, result.text);
        console.log(
            `Wrote ${bassPath} (${record.mode} pass over ${record.from.toFixed(1)}-${record.to.toFixed(1)} s, replayed).`,
        );
        for (const message of result.messages) console.log(message);
    } catch (error) {
        fail(error instanceof Error ? error.message : String(error));
    }
}

async function main(): Promise<void> {
    const parsed = parseTapArgs(process.argv.slice(2));
    if (parsed.kind === 'help') {
        console.log(
            `${USAGE}\n\nTap Space along to the track. Run once with --calibrate on a click track from\n` +
                '`npm run ground-truth -- <dir>` (it needs <name>.beats.json beside it) to store your offset and spread in\n' +
                `<dir>/${CALIBRATION_FILE}; then tap real tracks. Enter or Escape ends a run early.\n\n` +
                'Bass labels (--mode): kick taps Space on each kick (--snap moves each tap to the nearest low-band onset);\n' +
                'bass taps Space on each bass note (pitch is estimated, notes without one are skipped); span uses\n' +
                'K (kick-absent on/off), B (bass-absent on/off) and 1 groove, 2 breakdown, 3 build, 4 drop. Each run merges\n' +
                'into <track>.bass.json, replacing only its own labels inside --from..--to; --force starts the file afresh.\n' +
                'When a bass pass cannot be merged or written, the key presses are saved under .debug-out/tap-along/ and\n' +
                'the path is printed; --replay <that file> --dir <folder> merges them again without playing the track.',
        );
        return;
    }
    if (parsed.kind === 'error') fail(parsed.message);
    if (parsed.args.replay !== undefined) {
        replayEvents(parsed.args.dir, parsed.args.replay, parsed.args.force);
        return;
    }
    const { dir, track, viz, calibrate: calibrating, force, mode, snap } = parsed.args;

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
    const names = VISUALIZATIONS.map((visualization) => visualization.to.replace(/^\//, ''));
    if (!names.includes(viz)) fail(`Unknown visualizer "${viz}". Valid names: ${names.join(', ')}`);

    const trackPath = join(dirPath, track);
    const sidecarPath = join(dirPath, beatsSidecarName(track));
    const calibrationPath = join(dirPath, CALIBRATION_FILE);
    let trueBeats: number[] = [];
    if (calibrating) {
        if (!existsSync(sidecarPath)) {
            fail(
                `--calibrate needs ${beatsSidecarName(track)} beside the track; make it with: npm run ground-truth -- ${dir}`,
            );
        }
        trueBeats = parseBeatSidecar(readFileSync(sidecarPath, 'utf8')).beats;
    } else {
        if (!existsSync(calibrationPath)) {
            fail(`No ${CALIBRATION_FILE} in ${dir}. Run with --calibrate on a click track first.`);
        }
        if (mode === 'beats' && existsSync(sidecarPath) && !force) {
            fail(`${beatsSidecarName(track)} already exists; pass --force to overwrite it.`);
        }
    }
    const calibration = calibrating ? undefined : parseCalibration(readFileSync(calibrationPath, 'utf8'));

    // Bass labels: everything that can fail without a browser is settled here (an existing file to merge into, the
    // tempo, the audio for --snap and for pitch), so a typo costs no tapping.
    const bassPath = join(dirPath, bassSidecarName(track));
    let existingBass: ReturnType<typeof parseBassSidecar> | undefined;
    let bassBpm: number | undefined;
    let wav: ReturnType<typeof readWav> | undefined;
    if (mode !== 'beats') {
        if (existsSync(bassPath) && !force) {
            try {
                existingBass = parseBassSidecar(readFileSync(bassPath, 'utf8'));
            } catch (error) {
                fail(
                    `${bassSidecarName(track)} is not a valid .bass.json (${(error as Error).message}); fix it or pass --force.`,
                );
            }
        }
        if (parsed.args.genre === undefined && existingBass === undefined) {
            fail(`--genre is required for --mode ${mode} (no ${bassSidecarName(track)} to take it from).`);
        }
        const stem = beatsSidecarName(track).replace(/\.beats\.json$/, '');
        const bpmPath = join(dirPath, `${stem}.bpm`);
        const beatsPath = join(dirPath, beatsSidecarName(track));
        bassBpm = pickBpm(
            parsed.args.bpm,
            existsSync(bpmPath) ? parseBpmSidecar(readFileSync(bpmPath, 'utf8')) : undefined,
            existsSync(beatsPath) ? parseBeatSidecar(readFileSync(beatsPath, 'utf8')).tempo : undefined,
            existingBass?.bpm,
        );
        if (bassBpm === undefined) fail('No tempo: pass --bpm, or put a .bpm or .beats.json beside the track.');
        if (snap || mode === 'bass') {
            if (!track.toLowerCase().endsWith('.wav'))
                fail(`--snap and bass pitch need a WAV track; "${track}" is not.`);
            wav = readWav(readFileSync(trackPath));
        }
    }

    const port = await freePort();
    const origin = `http://localhost:${port}`;
    let server: ChildProcess | undefined;
    let browser: Browser | undefined;
    let cleanupRun: Promise<void> | undefined;
    const cleanup = (): Promise<void> => {
        cleanupRun ??= (async () => {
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
            if (signalExitCode !== undefined) {
                if (server) killTree(server);
                process.exit(code);
            }
            signalExitCode = code;
            void Promise.race([cleanup(), sleep(SIGNAL_CLEANUP_MS)]).finally(() => process.exit(code));
        });
    }

    let recorded: { events: KeyEvent[]; duration: number };
    try {
        // Starting the server and the browser takes several seconds with nothing to see, so say what is happening.
        console.log('Starting the dev server...');
        server = spawn(
            process.execPath,
            [resolve('node_modules/@react-router/dev/bin.cjs'), 'dev', '--port', String(port), '--strictPort'],
            { stdio: ['ignore', 'pipe', 'pipe'] },
        );
        const serverLines = captureLines(server);
        server.on('error', (error) => serverLines.push(`spawn failed: ${error.message}\n`, 2));
        await waitForServer(origin, server, serverLines);

        console.log('Opening the browser window...');
        // Always headed: the person taps in this window, so it must have focus.
        browser = await chromium.launch({ headless: false, args: ['--autoplay-policy=no-user-gesture-required'] });
        const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
        await page.addInitScript(installTapRecorder, KEY_NAMES);
        // Answered, so the dancer's strobe question never covers the page.
        await page.addInitScript((key) => localStorage.setItem(key, 'false'), STROBE_KEY);
        await page.goto(`${origin}/${viz}`);
        console.log('Loading the track...');
        await page.getByLabel('Audio file').setInputFiles(trackPath);
        await waitForPlaybackStart(page);
        // The source dialog stays open after a source starts; close it so the window has the scene alone.
        const done = page.getByRole('button', { name: 'Done' });
        if (await done.count()) await done.first().click();
        // Focus the page body so the first Space press reaches the recorder.
        await page
            .locator('body')
            .click({ position: { x: 5, y: 5 } })
            .catch(() => undefined);
        // The person is looking at this window, not the terminal, so the instruction and a running tap count go on
        // the page. A tap that does not raise the count did not reach the recorder.
        await page.evaluate((instruction) => {
            const banner = document.createElement('div');
            banner.style.cssText =
                'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:12px 20px;' +
                'border-radius:8px;background:rgba(0,0,0,0.8);color:#fff;font:600 18px system-ui,sans-serif;' +
                'pointer-events:none';
            const state = (window as unknown as { __tapAlong: { events: unknown[] } }).__tapAlong;
            const show = () => {
                banner.textContent = `${instruction} (${state.events.length} keys). Enter or Esc to finish.`;
            };
            show();
            document.body.append(banner);
            window.addEventListener('keydown', () => setTimeout(show, 0), true);
        }, BANNERS[mode]);
        console.log(`Playing. ${BANNERS[mode]}; Enter or Escape ends the run early.`);
        recorded = await recordTaps(page);
    } finally {
        await cleanup();
    }

    const rawTaps = recorded.events.filter((event) => event.key === 'space').map((event) => event.t);
    const taps = cleanTaps(rawTaps);
    console.log(`Recorded ${rawTaps.length} taps, kept ${taps.length} after clean-up.`);
    try {
        if (mode !== 'beats' && calibration && bassBpm !== undefined) {
            // Labels outside the excerpt are dropped, never invented; the end defaults to where playback ended.
            const record: TapEventsRecord = {
                version: 1,
                track,
                mode,
                genre: parsed.args.genre,
                bpm: bassBpm,
                from: parsed.args.from ?? 0,
                to: parsed.args.to ?? recorded.duration,
                snap,
                offsetMs: calibration.offsetMs,
                noiseFloorMs: calibration.noiseFloorMs,
                events: recorded.events,
            };
            // The tapping took minutes and cannot be redone from the label file, so a merge or write that fails keeps
            // the key presses where `--replay` can find them.
            try {
                const result = runBassPass({ record, existing: existingBass, wav });
                writeFileSync(bassPath, result.text);
                console.log(
                    `Wrote ${bassPath} (${mode} pass over ${record.from.toFixed(1)}-${record.to.toFixed(1)} s).`,
                );
                for (const message of result.messages) console.log(message);
            } catch (error) {
                const saved = saveTapEvents(record);
                const reason = error instanceof Error ? error.message : String(error);
                // Printed here because the final handler keeps only the first line of an error.
                console.error(`Your key presses are saved in ${saved}`);
                console.error(`Redo the merge with: npm run tap:beats -- --dir ${dir} --replay ${saved}`);
                throw new Error(reason);
            }
            console.log(`Offset removed: ${calibration.offsetMs.toFixed(1)} ms.`);
        } else if (calibrating) {
            const result = calibrate(taps, trueBeats, track);
            writeFileSync(calibrationPath, `${JSON.stringify(result, null, 2)}\n`);
            console.log(`Offset: ${result.offsetMs.toFixed(1)} ms (negative means you tap early).`);
            console.log(`Tap-noise floor: ${result.noiseFloorMs.toFixed(1)} ms.`);
            console.log(`Wrote ${calibrationPath}`);
        } else if (calibration) {
            const bpmPath = join(dirPath, `${beatsSidecarName(track).replace(/\.beats\.json$/, '')}.bpm`);
            const bpmSidecar = existsSync(bpmPath) ? parseBpmSidecar(readFileSync(bpmPath, 'utf8')) : undefined;
            const sidecar = buildTappedSidecar({ track, taps, calibration, bpmSidecar });
            writeFileSync(sidecarPath, `${JSON.stringify(sidecar, null, 2)}\n`);
            console.log(`Wrote ${sidecarPath} (${sidecar.beats.length} beats, ${sidecar.tempo.toFixed(1)} BPM).`);
            console.log(
                `Offset removed: ${calibration.offsetMs.toFixed(1)} ms; tap-noise floor: ${calibration.noiseFloorMs.toFixed(1)} ms.`,
            );
        }
    } catch (error) {
        throw new UserError(error instanceof Error ? error.message : String(error));
    }
}

main().then(
    () => process.exit(0),
    (error: unknown) => {
        if (signalExitCode !== undefined) return;
        fail(error instanceof Error ? error.message.split('\n')[0] : String(error));
    },
);
