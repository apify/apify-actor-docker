import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { valid } from 'semver';

import { fetchNodeRuntimeVersions, fetchPythonRuntimeVersions } from './runtime-versions.ts';

describe('fetchNodeRuntimeVersions', () => {
	it('returns valid semver versions for each requested major', async () => {
		const result = await fetchNodeRuntimeVersions(['20', '22']);

		assert.equal(result.length, 2);

		for (const version of result) {
			assert.notEqual(valid(version), null);
		}

		assert.match(result[0], /^20\.\d+\.\d+$/);
		assert.match(result[1], /^22\.\d+\.\d+$/);
	});

	it('preserves the input order', async () => {
		const [forward, reverse] = await Promise.all([
			fetchNodeRuntimeVersions(['20', '22']),
			fetchNodeRuntimeVersions(['22', '20']),
		]);

		assert.equal(forward[0], reverse[1]);
		assert.equal(forward[1], reverse[0]);
	});

	it('throws for a non-existent major version', async () => {
		await assert.rejects(fetchNodeRuntimeVersions(['99']), {
			message: 'No Node.js release found for major version 99',
		});
	});
});

describe('fetchPythonRuntimeVersions', () => {
	it('returns valid patch versions for each requested major.minor', async () => {
		const result = await fetchPythonRuntimeVersions(['3.12', '3.13']);

		assert.equal(result.length, 2);

		assert.match(result[0], /^3\.12\.\d+$/);
		assert.match(result[1], /^3\.13\.\d+$/);
	});

	it('preserves the input order', async () => {
		const [forward, reverse] = await Promise.all([
			fetchPythonRuntimeVersions(['3.12', '3.13']),
			fetchPythonRuntimeVersions(['3.13', '3.12']),
		]);

		assert.equal(forward[0], reverse[1]);
		assert.equal(forward[1], reverse[0]);
	});

	it('throws for a non-existent version cycle', async () => {
		await assert.rejects(fetchPythonRuntimeVersions(['3.99']), {
			message: 'No Python release found for version 3.99',
		});
	});
});

describe('runtime versions without published official images', () => {
	afterEach(() => mock.restoreAll());

	// Serves the upstream version lists and answers Docker Hub tag lookups from `publishedTags`.
	function mockFetch({ upstream, publishedTags }: { upstream: unknown; publishedTags: string[] }) {
		mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
			const url = input.toString();
			const tag = url.match(/repositories\/(\w+)\/tags\/(.+)$/);

			if (tag) {
				return new Response(null, { status: publishedTags.includes(`${tag[1]}:${tag[2]}`) ? 200 : 404 });
			}

			return Response.json(upstream);
		});
	}

	it('falls back to the newest Node.js version with published images', async () => {
		mockFetch({
			upstream: [{ version: 'v26.15.1' }, { version: 'v26.15.0' }, { version: 'v26.14.0' }],
			publishedTags: [
				'node:26.15.0-alpine',
				'node:26.15.0-trixie-slim',
				'node:26.14.0-alpine',
				'node:26.14.0-trixie-slim',
			],
		});

		assert.deepEqual(await fetchNodeRuntimeVersions(['26']), ['26.15.0']);
	});

	it('requires every Node.js image variant to be published', async () => {
		mockFetch({
			upstream: [{ version: 'v26.15.1' }, { version: 'v26.15.0' }],
			publishedTags: ['node:26.15.1-alpine', 'node:26.15.0-alpine', 'node:26.15.0-trixie-slim'],
		});

		assert.deepEqual(await fetchNodeRuntimeVersions(['26']), ['26.15.0']);
	});

	it('falls back to the previous Python patch with published images', async () => {
		mockFetch({
			upstream: [{ cycle: '3.13', latest: '3.13.18' }],
			publishedTags: ['python:3.13.17-slim-trixie'],
		});

		assert.deepEqual(await fetchPythonRuntimeVersions(['3.13']), ['3.13.17']);
	});

	it('identifies itself to Docker Hub', async () => {
		const userAgents: (string | null)[] = [];
		mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
			if (!input.toString().includes('hub.docker.com')) return Response.json([{ version: 'v26.15.1' }]);
			userAgents.push(new Headers(init?.headers).get('user-agent'));
			return new Response(null, { status: 200 });
		});

		await fetchNodeRuntimeVersions(['26']);

		assert.ok(userAgents.length > 0);
		for (const userAgent of userAgents) assert.match(userAgent ?? '', /^apify-actor-docker/);
	});

	it('throws when Docker Hub fails', async () => {
		mock.method(globalThis, 'fetch', async (input: string | URL | Request) =>
			input.toString().includes('hub.docker.com')
				? new Response('rate limited', { status: 429 })
				: Response.json([{ version: 'v26.15.1' }]),
		);

		await assert.rejects(fetchNodeRuntimeVersions(['26']), {
			message: 'Failed to check the node:26.15.1-alpine image on Docker Hub',
		});
	});
});
