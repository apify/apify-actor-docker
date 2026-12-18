import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
	assertMatrixFitsJobLimit,
	assertReleaseTagAllowsVersionOverride,
	parseVersionOverride,
	selectVersions,
} from './version-override.ts';

const versions = ['1.58.0', '1.58.1', '1.59.0', '1.60.0', '1.61.0', '1.62.0', '1.62.1', '1.63.0', '1.64.0'];

describe('parseVersionOverride', () => {
	it('returns nothing when the override is not set', () => {
		assert.equal(parseVersionOverride(undefined), undefined);
		assert.equal(parseVersionOverride(''), undefined);
		assert.equal(parseVersionOverride('  '), undefined);
	});

	it('reads a bare number as a count of versions', () => {
		assert.deepEqual(parseVersionOverride('10'), { type: 'count', count: 10 });
		assert.deepEqual(parseVersionOverride(' 24 '), { type: 'count', count: 24 });
	});

	it('reads anything else as a semver range', () => {
		assert.deepEqual(parseVersionOverride('>=1.58.0 <1.64.0'), { type: 'range', range: '>=1.58.0 <1.64.0' });
		assert.deepEqual(parseVersionOverride('24.x'), { type: 'range', range: '24.x' });
		assert.deepEqual(parseVersionOverride('1.62.1'), { type: 'range', range: '1.62.1' });
	});

	it('rejects a count of zero and invalid ranges', () => {
		assert.throws(() => parseVersionOverride('0'), /at least 1/);
		assert.throws(() => parseVersionOverride('last five'), /expected a number of versions/);
		assert.throws(() => parseVersionOverride('-3'), /expected a number of versions/);
	});
});

describe('selectVersions', () => {
	it('picks the newest versions for a count', () => {
		assert.deepEqual(selectVersions(versions, { type: 'count', count: 1 }), ['1.64.0']);
		assert.deepEqual(selectVersions(versions, { type: 'count', count: 3 }), ['1.62.1', '1.63.0', '1.64.0']);
		assert.deepEqual(selectVersions(versions, { type: 'count', count: 100 }), versions);
	});

	it('picks the versions inside a range', () => {
		assert.deepEqual(selectVersions(versions, { type: 'range', range: '>=1.62.0 <1.64.0' }), [
			'1.62.0',
			'1.62.1',
			'1.63.0',
		]);
		assert.deepEqual(selectVersions(versions, { type: 'range', range: '~1.58.0' }), ['1.58.0', '1.58.1']);
	});

	it('picks nothing when no version is inside the range', () => {
		assert.deepEqual(selectVersions(versions, { type: 'range', range: '>=2.0.0' }), []);
	});

	it('applies the same window to a subset of the versions, like the ones camoufox supports', () => {
		const camoufoxVersions = versions.filter((version) => version < '1.61.0');

		assert.deepEqual(selectVersions(camoufoxVersions, { type: 'range', range: '>=1.60.0 <1.64.0' }), ['1.60.0']);
		assert.deepEqual(selectVersions(camoufoxVersions, { type: 'range', range: '>=1.62.0 <1.64.0' }), []);
	});
});

describe('assertReleaseTagAllowsVersionOverride', () => {
	it('only allows the latest release tag', () => {
		assert.doesNotThrow(() => assertReleaseTagAllowsVersionOverride('latest'));
		assert.throws(() => assertReleaseTagAllowsVersionOverride('beta'), /:24-beta/);
	});
});

describe('assertMatrixFitsJobLimit', () => {
	it('accepts a matrix of up to 256 jobs', () => {
		assert.doesNotThrow(() => assertMatrixFitsJobLimit(256, versions, 15));
	});

	it('rejects a bigger matrix and suggests ranges that fit', () => {
		const manyVersions = Array.from({ length: 40 }, (_, i) => `1.${i}.0`);

		assert.throws(
			() => assertMatrixFitsJobLimit(600, manyVersions, 15),
			(error: Error) => {
				assert.match(error.message, /600 jobs across 40 versions/);
				// 256 / 15 -> 17 versions per run
				assert.deepEqual(error.message.split('\n').slice(2), [
					'  >=1.0.0 <=1.16.0',
					'  >=1.17.0 <=1.33.0',
					'  >=1.34.0 <=1.39.0',
				]);

				return true;
			},
		);
	});
});
