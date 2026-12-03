import { satisfies } from 'semver';
import { fetchPackageManifest } from './npm.ts';

/**
 * Picks the newest crawlee version the given apify version can run with, based on the range apify declares for
 * `@crawlee/core`.
 *
 * The images force apify's `@crawlee/*` dependencies to the installed crawlee version, so pairing apify with a
 * crawlee major it was not built for (e.g. crawlee 4 released before apify 4) produces an image that crashes on
 * `require('apify')`.
 *
 * Falls back to the newest crawlee version if the range cannot be read or nothing satisfies it.
 */
export async function resolveCrawleeVersionForApify(apifyVersion: string, crawleeVersions: string[]) {
	const latestCrawleeVersion = crawleeVersions.at(-1)!;

	let range: string | undefined;

	try {
		const manifest = await fetchPackageManifest('apify', apifyVersion);

		range = manifest.dependencies?.['@crawlee/core'] ?? manifest.peerDependencies?.['@crawlee/core'];
	} catch (error) {
		console.error(`Failed to read the supported crawlee range from apify@${apifyVersion}`, error);
	}

	if (range === undefined) {
		return latestCrawleeVersion;
	}

	const compatibleVersion = crawleeVersions.findLast((version) => satisfies(version, range));

	if (compatibleVersion === undefined) {
		console.error(`No crawlee version satisfies ${range} (from apify@${apifyVersion}), using the latest one`);

		return latestCrawleeVersion;
	}

	if (compatibleVersion !== latestCrawleeVersion) {
		console.error(
			`apify@${apifyVersion} supports crawlee ${range}, using crawlee@${compatibleVersion} instead of ${latestCrawleeVersion}`,
		);
	}

	return compatibleVersion;
}
