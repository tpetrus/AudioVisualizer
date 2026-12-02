// Starts the app's dev server on a free port for a local browser-driven script, and stops it with everything it
// started. Not part of the app bundle. debug:viz and tap:beats still carry their own copies of this, with extras they
// need (the server's last lines in their errors); new scripts should use this one.

import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

const SERVER_TIMEOUT_MS = 60_000;

export interface DevServer {
    origin: string;
    stop(): void;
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

// On Windows a plain kill leaves the server's children behind, so the whole tree is ended.
function killTree(child: ChildProcess): void {
    if (child.pid === undefined || child.exitCode !== null) return;
    if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
        child.kill('SIGTERM');
    }
}

// Resolves once the server answers; rejects if it exits first or takes longer than a minute.
export async function startDevServer(): Promise<DevServer> {
    const port = await freePort();
    const origin = `http://localhost:${port}`;
    const child = spawn(
        process.execPath,
        [resolve('node_modules/@react-router/dev/bin.cjs'), 'dev', '--port', String(port), '--strictPort'],
        { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    // Reading the pipes keeps the server from blocking on a full buffer; the last lines explain a failed start.
    let tail = '';
    for (const stream of [child.stdout, child.stderr]) {
        stream?.setEncoding('utf8');
        stream?.on('data', (chunk: string) => {
            tail = (tail + chunk).slice(-2000);
        });
    }
    const server: DevServer = { origin, stop: () => killTree(child) };
    const deadline = Date.now() + SERVER_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (child.exitCode !== null) throw new Error(`The dev server exited before it answered:\n${tail}`);
        try {
            if ((await fetch(origin)).ok) return server;
        } catch {
            // Not listening yet.
        }
        await new Promise((done) => setTimeout(done, 250));
    }
    server.stop();
    throw new Error(`The dev server did not answer within ${SERVER_TIMEOUT_MS / 1000} s:\n${tail}`);
}
