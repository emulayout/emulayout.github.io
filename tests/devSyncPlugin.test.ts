import { describe, expect, test } from 'bun:test';
import {
	createDevSyncMiddleware,
	DEV_SYNC_ARGS,
	DEV_SYNC_ENDPOINT,
	type DevSyncResponse
} from '../bin/dev-sync-plugin.js';
import { parseSyncArgs } from '../bin/sync.js';

function createMockResponse() {
	const headers = new Map<string, string>();
	let body = '';
	const res: DevSyncResponse = {
		statusCode: 200,
		writableEnded: false,
		setHeader(name: string, value: string) {
			headers.set(name, value);
		},
		end(chunk = '') {
			body += chunk;
			res.writableEnded = true;
		}
	};
	return {
		res,
		headers,
		json: () => JSON.parse(body) as Record<string, unknown>
	};
}

describe('dev sync middleware', () => {
	test('runs sync-all in normal mode without --force', () => {
		expect(DEV_SYNC_ARGS).toEqual(['run', './bin/sync.js', '--all']);
		expect(DEV_SYNC_ARGS).not.toContain('--force');
		expect(parseSyncArgs(DEV_SYNC_ARGS.slice(2))).toEqual({
			targets: ['catalog', 'cmini-stats', 'mana2-stats', 'cyanophage', 'details'],
			mode: 'normal',
			yes: false,
			interactive: false
		});
	});

	test('passes unrelated routes to next()', async () => {
		const { middleware } = createDevSyncMiddleware({
			runSync: async () => {}
		});
		const mock = createMockResponse();
		let nextCalled = false;

		await middleware({ url: '/layouts/qwerty', method: 'POST' }, mock.res, () => {
			nextCalled = true;
		});

		expect(nextCalled).toBe(true);
		expect(mock.res.writableEnded).toBe(false);
	});

	test('rejects non-POST methods with 405', async () => {
		const { middleware } = createDevSyncMiddleware({
			runSync: async () => {}
		});
		const mock = createMockResponse();

		await middleware({ url: DEV_SYNC_ENDPOINT, method: 'GET' }, mock.res, () => {});

		expect(mock.res.statusCode).toBe(405);
		expect(mock.headers.get('Allow')).toBe('POST');
		expect(mock.json()).toEqual({ ok: false, error: 'Method not allowed.' });
	});

	test('prevents overlapping sync runs with 409 and returns 200 on success', async () => {
		let resolveRun!: () => void;
		let callCount = 0;
		const { middleware } = createDevSyncMiddleware({
			runSync: () => {
				callCount += 1;
				return new Promise<void>((resolve) => {
					resolveRun = resolve;
				});
			}
		});

		const first = createMockResponse();
		const second = createMockResponse();

		const firstPromise = middleware(
			{ url: `${DEV_SYNC_ENDPOINT}?t=1`, method: 'POST' },
			first.res,
			() => {}
		);
		await Promise.resolve();

		await middleware({ url: DEV_SYNC_ENDPOINT, method: 'POST' }, second.res, () => {});
		expect(second.res.statusCode).toBe(409);
		expect(second.json()).toEqual({ ok: false, error: 'A sync is already running.' });
		expect(callCount).toBe(1);

		resolveRun();
		await firstPromise;
		expect(first.res.statusCode).toBe(200);
		expect(first.json()).toEqual({ ok: true });
	});

	test('returns 500 on failure and unlocks subsequent retries', async () => {
		let shouldFail = true;
		const { middleware } = createDevSyncMiddleware({
			runSync: async () => {
				if (shouldFail) {
					throw new Error('upstream timeout');
				}
			}
		});

		const failed = createMockResponse();
		await middleware({ url: DEV_SYNC_ENDPOINT, method: 'POST' }, failed.res, () => {});
		expect(failed.res.statusCode).toBe(500);
		expect(failed.json()).toEqual({ ok: false, error: 'upstream timeout' });

		shouldFail = false;
		const retried = createMockResponse();
		await middleware({ url: DEV_SYNC_ENDPOINT, method: 'POST' }, retried.res, () => {});
		expect(retried.res.statusCode).toBe(200);
		expect(retried.json()).toEqual({ ok: true });
	});
});
