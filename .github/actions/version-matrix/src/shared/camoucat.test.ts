import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { resolveCamoucatPlaywrightVersions } from './camoucat.ts';

describe('resolveCamoucatPlaywrightVersions', () => {
	it('reads the supported Playwright range from Camoucat and Camoucore on PyPI', async () => {
		const versions = ['1.61.0', '1.62.0', '1.63.0'];
		const result = await resolveCamoucatPlaywrightVersions('0.5.13', versions);

		assert.equal(result.range, '<1.63');
		assert.deepEqual(result.versions, ['1.61.0', '1.62.0']);
	});

	it('returns no versions when the Camoucat release cannot be resolved', async () => {
		const result = await resolveCamoucatPlaywrightVersions('0.0.0-does-not-exist', ['1.62.0']);

		assert.equal(result.range, undefined);
		assert.deepEqual(result.versions, []);
	});
});
