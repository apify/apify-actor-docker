import { compare, satisfies, validRange } from 'semver';

/**
 * GitHub rejects a workflow whose matrix expands to more jobs than this.
 */
export const maxMatrixJobs = 256;

export type VersionWindow = { type: 'count'; count: number } | { type: 'range'; range: string };

/**
 * Parses the manual override for which framework versions a release workflow builds. It is either a number, meaning
 * "the last N versions", or a semver range (e.g. `>=1.58.0 <1.64.0`).
 *
 * A bare number is always a count, never a major version - use `24.x` to select a major.
 */
export function parseVersionOverride(raw: string | undefined): VersionWindow | undefined {
	const value = raw?.trim();

	if (!value) {
		return undefined;
	}

	if (/^\d+$/.test(value)) {
		const count = Number(value);

		if (count < 1) {
			throw new Error(`Invalid versions override "${value}": the number of versions must be at least 1`);
		}

		return { type: 'count', count };
	}

	if (validRange(value) === null) {
		throw new Error(
			`Invalid versions override "${value}": expected a number of versions (e.g. 10) or a semver range (e.g. >=1.58.0 <1.64.0)`,
		);
	}

	return { type: 'range', range: value };
}

/**
 * Picks the versions to build out of all the released ones, which must be sorted from oldest to newest.
 */
export function selectVersions(versions: string[], window: VersionWindow) {
	if (window.type === 'count') {
		return versions.slice(-window.count);
	}

	return versions.filter((version) => satisfies(version, window.range));
}

/**
 * Every version of a non-`latest` release pushes the moving runtime tag (e.g. `:24-beta`), so a backfill of old
 * versions would leave that tag pointing at one of them.
 */
export function assertReleaseTagAllowsVersionOverride(releaseTag: string) {
	if (releaseTag !== 'latest') {
		throw new Error(
			`The versions override can only be used with the "latest" release tag, got "${releaseTag}". Other release tags move tags like ":24-${releaseTag}" for every version built, which would point them at an old version.`,
		);
	}
}

/**
 * Fails when the matrix is too big for GitHub to accept, and suggests ranges to run one at a time instead.
 *
 * @param maxJobsPerVersion How many jobs one version adds at most (runtime versions x images)
 */
export function assertMatrixFitsJobLimit(jobCount: number, versions: string[], maxJobsPerVersion: number) {
	if (jobCount <= maxMatrixJobs) {
		return;
	}

	const sortedVersions = [...new Set(versions)].sort(compare);
	const versionsPerRun = Math.floor(maxMatrixJobs / maxJobsPerVersion);
	const ranges: string[] = [];

	for (let i = 0; i < sortedVersions.length; i += versionsPerRun) {
		const chunk = sortedVersions.slice(i, i + versionsPerRun);

		ranges.push(`>=${chunk[0]} <=${chunk.at(-1)}`);
	}

	throw new Error(
		[
			`The matrix has ${jobCount} jobs across ${sortedVersions.length} versions, but GitHub allows at most ${maxMatrixJobs} jobs per matrix.`,
			`Run the workflow once per range instead (at most ${versionsPerRun} versions each):`,
			...ranges.map((range) => `  ${range}`),
		].join('\n'),
	);
}
