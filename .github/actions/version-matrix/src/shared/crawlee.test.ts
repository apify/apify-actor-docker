import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { resolveCrawleeVersionForApify } from './crawlee.ts';

const crawleeVersions = ['3.17.0', '3.18.1', '3.18.2', '4.0.0'];

describe('resolveCrawleeVersionForApify', () => {
	it('picks the newest crawlee version inside the range apify declares', async () => {
		// apify 3.8.0 declares `@crawlee/core: ^3.18.2`
		assert.equal(await resolveCrawleeVersionForApify('3.8.0', crawleeVersions), '3.18.2');
	});

	it('falls back to the newest crawlee version when nothing satisfies the range', async () => {
		assert.equal(await resolveCrawleeVersionForApify('3.8.0', ['2.0.0', '4.0.0']), '4.0.0');
	});

	it('falls back to the newest crawlee version when the apify manifest cannot be read', async () => {
		assert.equal(await resolveCrawleeVersionForApify('0.0.0-does-not-exist', crawleeVersions), '4.0.0');
	});
});
