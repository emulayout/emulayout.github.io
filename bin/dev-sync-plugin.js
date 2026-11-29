import { spawn } from 'node:child_process';

export const DEV_SYNC_ENDPOINT = '/__dev/sync-akl';
export const DEV_SYNC_ARGS = Object.freeze(['run', './bin/sync.js', '--all']);

const MAX_OUTPUT_TAIL_CHARS = 2000;

/**
 * @typedef {object} DevSyncRun
 * @property {Promise<void>} promise
 * @property {() => void} [cancel]
 */

/**
 * @typedef {object} DevSyncRequest
 * @property {string} [url]
 * @property {string} [method]
 */

/**
 * @typedef {object} DevSyncResponse
 * @property {number} statusCode
 * @property {boolean} writableEnded
 * @property {(name: string, value: string) => void} setHeader
 * @property {(chunk?: string) => void} end
 */

/**
 * @param {string} current
 * @param {string} chunk
 * @returns {string}
 */
function appendTail(current, chunk) {
	const combined = current + chunk;
	return combined.length <= MAX_OUTPUT_TAIL_CHARS
		? combined
		: combined.slice(combined.length - MAX_OUTPUT_TAIL_CHARS);
}

/**
 * Spawns `bun run ./bin/sync.js --all` in `rootDir`, forwarding output to the dev server terminal.
 * Uses `node:child_process` so it works cleanly whether Vite runs on Node or Bun.
 * @param {string} rootDir
 * @returns {DevSyncRun}
 */
export function runSyncProcess(rootDir) {
	const child = spawn('bun', [...DEV_SYNC_ARGS], {
		cwd: rootDir,
		stdio: ['ignore', 'pipe', 'pipe']
	});

	let stderrTail = '';
	let stdoutTail = '';

	child.stdout?.on('data', (chunk) => {
		const text = String(chunk);
		stdoutTail = appendTail(stdoutTail, text);
		process.stdout.write(text);
	});

	child.stderr?.on('data', (chunk) => {
		const text = String(chunk);
		stderrTail = appendTail(stderrTail, text);
		process.stderr.write(text);
	});

	/** @type {Promise<void>} */
	const promise = new Promise((resolve, reject) => {
		child.once('error', (error) => {
			reject(error);
		});

		child.once('close', (code, signal) => {
			if (code === 0) {
				resolve();
				return;
			}
			const output = (stderrTail.trim() || stdoutTail.trim())
				.split('\n')
				.filter(Boolean)
				.slice(-4)
				.join(' ');
			const reason = signal
				? `Sync terminated by signal ${signal}`
				: `Sync exited with code ${code ?? 'unknown'}`;
			reject(new Error(output ? `${reason}: ${output}` : reason));
		});
	});

	return {
		promise,
		cancel: () => {
			if (!child.killed && child.exitCode === null && child.signalCode === null) {
				child.kill();
			}
		}
	};
}

/**
 * @param {DevSyncResponse} res
 * @param {number} statusCode
 * @param {Record<string, unknown>} payload
 */
function sendJson(res, statusCode, payload) {
	if (res.writableEnded) return;
	res.statusCode = statusCode;
	res.setHeader('Cache-Control', 'no-store');
	res.setHeader('Content-Type', 'application/json; charset=utf-8');
	res.end(JSON.stringify(payload));
}

/**
 * Creates Connect-compatible middleware handling `POST /__dev/sync-akl` without concurrent overlaps.
 * @param {{ rootDir?: string; runSync?: () => DevSyncRun | Promise<void> }} [options]
 */
export function createDevSyncMiddleware(options = {}) {
	const rootDir = options.rootDir ?? process.cwd();
	const runSync = options.runSync ?? (() => runSyncProcess(rootDir));

	/** @type {DevSyncRun | null} */
	let inFlight = null;

	/**
	 * @param {DevSyncRequest} req
	 * @param {DevSyncResponse} res
	 * @param {(err?: unknown) => void} next
	 */
	async function middleware(req, res, next) {
		const pathname = (req.url ?? '').split('?')[0];
		if (pathname !== DEV_SYNC_ENDPOINT) {
			next();
			return;
		}

		if (req.method !== 'POST') {
			res.setHeader('Allow', 'POST');
			sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
			return;
		}

		if (inFlight !== null) {
			sendJson(res, 409, { ok: false, error: 'A sync is already running.' });
			return;
		}

		const started = runSync();
		const run = started instanceof Promise ? { promise: started } : started;
		inFlight = run;

		try {
			await run.promise;
			sendJson(res, 200, { ok: true });
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			sendJson(res, 500, { ok: false, error: message || 'Sync failed.' });
		} finally {
			if (inFlight === run) {
				inFlight = null;
			}
		}
	}

	function dispose() {
		inFlight?.cancel?.();
		inFlight = null;
	}

	return { middleware, dispose };
}

/**
 * Dev-only Vite plugin exposing `POST /__dev/sync-akl` to sync all AKL data without `--force`.
 * @returns {import('vite').Plugin}
 */
export function devSyncPlugin() {
	return {
		name: 'emulayout-dev-sync',
		apply: 'serve',
		configureServer(server) {
			const { middleware, dispose } = createDevSyncMiddleware({
				rootDir: server.config.root
			});
			server.middlewares.use(middleware);
			server.httpServer?.once('close', dispose);
		}
	};
}
