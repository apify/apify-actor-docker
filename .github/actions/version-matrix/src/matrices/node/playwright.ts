import {
	type CacheValues,
	getCertificatesUpdatedAt,
	needsToRunMatrixGeneration,
	updateCacheState,
} from '../../shared/cache.ts';
import { resolveCamoufoxPlaywrightVersions } from '../../shared/camoufox.ts';
import {
	emptyMatrix,
	latestNodeVersion,
	setParametersForTriggeringUpdateWorkflowOnActorTemplates,
	shouldUseLastFive,
	supportedNodeVersions,
} from '../../shared/constants.ts';
import { resolveCrawleeVersionForApify } from '../../shared/crawlee.ts';
import { fetchPackageVersions } from '../../shared/npm.ts';
import { fetchNodeRuntimeVersions } from '../../shared/runtime-versions.ts';
import {
	assertMatrixFitsJobLimit,
	assertReleaseTagAllowsVersionOverride,
	parseVersionOverride,
	selectVersions,
} from '../../shared/version-override.ts';

const playwrightVersions = await fetchPackageVersions('playwright');
const apifyVersions = await fetchPackageVersions('apify');
const crawleeVersions = await fetchPackageVersions('crawlee');
const camoufoxVersions = await fetchPackageVersions('camoufox-js');
const nodeRuntimeVersions = await fetchNodeRuntimeVersions(supportedNodeVersions);

// A manual backfill of older versions. It rebuilds exactly the requested versions and leaves the cache state alone, so
// that the next scheduled run still compares against the last regular build.
const versionOverride = parseVersionOverride(process.env.VERSIONS_OVERRIDE);

if (versionOverride) {
	assertReleaseTagAllowsVersionOverride(process.env.RELEASE_TAG || 'latest');
	console.error('Using custom playwright versions:', process.env.VERSIONS_OVERRIDE);
} else if (!shouldUseLastFive) {
	console.warn('Testing with only the latest version of playwright to speed up CI');
}

const versionWindow = versionOverride ?? { type: 'count', count: shouldUseLastFive ? 5 : 1 };

const playwrightVersionsToBuild = selectVersions(playwrightVersions, versionWindow);

if (!playwrightVersionsToBuild.length) {
	throw new Error(`No playwright version matches "${process.env.VERSIONS_OVERRIDE}"`);
}

// Always the newest release, even when it is not being built, so that a backfill never moves the `:24` / `:latest` tags
const latestPlaywrightVersion = playwrightVersions.at(-1)!;
let latestApifyVersion = apifyVersions.at(-1)!;
let latestCrawleeVersion = await resolveCrawleeVersionForApify(latestApifyVersion, crawleeVersions);
let latestCamoufoxVersion = camoufoxVersions.at(-1)!;

// Camoufox does not support every Playwright release, so its images are built with the newest Playwright versions it
// declares support for, picked from all releases instead of just the last five - otherwise the camoufox image would
// drop out of the matrix entirely once the last five releases are all unsupported.
const { range: camoufoxPlaywrightRange, versions: supportedCamoufoxPlaywrightVersions } =
	await resolveCamoufoxPlaywrightVersions('node', latestCamoufoxVersion, playwrightVersions);
const camoufoxPlaywrightVersions = selectVersions(supportedCamoufoxPlaywrightVersions, versionWindow);
const latestCamoufoxPlaywrightVersion = supportedCamoufoxPlaywrightVersions.at(-1);

const certificatesUpdatedAt = await getCertificatesUpdatedAt();

console.error('Playwright versions to build', playwrightVersionsToBuild);
console.error('Latest playwright version', latestPlaywrightVersion);
console.error('Latest apify version', latestApifyVersion);
console.error('Latest crawlee version', latestCrawleeVersion);
console.error('Latest camoufox version', latestCamoufoxVersion);
console.error(
	`Playwright versions for camoufox (camoufox-js@${latestCamoufoxVersion} supports ${camoufoxPlaywrightRange ?? 'nothing we could resolve'})`,
	camoufoxPlaywrightVersions.length ? camoufoxPlaywrightVersions : '(none, camoufox images will be skipped)',
);
console.error('Node runtime versions', nodeRuntimeVersions);
console.error('Certificates updated at', certificatesUpdatedAt || '(not available)');

if (process.env.CRAWLEE_VERSION) {
	console.error('Using custom crawlee version:', process.env.CRAWLEE_VERSION);
	latestCrawleeVersion = process.env.CRAWLEE_VERSION;
}

if (process.env.APIFY_VERSION) {
	console.error('Using custom apify version:', process.env.APIFY_VERSION);
	latestApifyVersion = process.env.APIFY_VERSION;
}

const cacheParams: CacheValues = {
	NODE_VERSION: supportedNodeVersions,
	NODE_RUNTIME_VERSION: nodeRuntimeVersions,
	PLAYWRIGHT_VERSION: playwrightVersionsToBuild,
	APIFY_VERSION: [latestApifyVersion],
	CRAWLEE_VERSION: [latestCrawleeVersion],
	CAMOUFOX_VERSION: [latestCamoufoxVersion],
	CAMOUFOX_PLAYWRIGHT_VERSION: camoufoxPlaywrightVersions,
	CERTIFICATES_UPDATED_AT: certificatesUpdatedAt ? [certificatesUpdatedAt] : [],
};

await setParametersForTriggeringUpdateWorkflowOnActorTemplates(
	'node',
	latestPlaywrightVersion,
	latestCamoufoxPlaywrightVersion,
);

if (!versionOverride && !(await needsToRunMatrixGeneration('node:playwright', cacheParams))) {
	console.error('Matrix generation is not needed, exiting.');

	console.log(emptyMatrix);

	process.exit(0);
}

const imageNames = [
	'node-playwright',
	'node-playwright-chrome',
	'node-playwright-firefox',
	'node-playwright-webkit',
	'node-playwright-camoufox',
] as const;

// Images that require Chrome/Chromium cannot be built for arm64 on Linux
const arm64UnsupportedImages: ReadonlySet<string> = new Set(['node-playwright', 'node-playwright-chrome']);

const matrix = {
	include: [] as {
		'image-name': (typeof imageNames)[number];
		'node-version': string;
		'playwright-version': string;
		'apify-version': string;
		'crawlee-version': string;
		'camoufox-version': string;
		'is-latest': 'true' | 'false';
		'latest-node-version': string;
		'supports-arm64': 'true' | 'false';
	}[],
};

for (const nodeVersion of supportedNodeVersions) {
	for (const imageName of imageNames) {
		const isCamoufoxImage = imageName === 'node-playwright-camoufox';

		// The camoufox image only supports a subset of the Playwright versions, so it gets its own version list, along
		// with its own "latest" version - otherwise it would never receive the moving tags (e.g. `:24`, `:latest`).
		const imagePlaywrightVersions = isCamoufoxImage ? camoufoxPlaywrightVersions : playwrightVersionsToBuild;
		const latestImagePlaywrightVersion = isCamoufoxImage
			? latestCamoufoxPlaywrightVersion
			: latestPlaywrightVersion;

		for (const playwrightVersion of imagePlaywrightVersions) {
			matrix.include.push({
				'image-name': imageName,
				'node-version': nodeVersion,
				'playwright-version': playwrightVersion,
				'apify-version': `^${latestApifyVersion}`,
				'crawlee-version': `^${latestCrawleeVersion}`,
				'camoufox-version': `^${latestCamoufoxVersion}`,
				'is-latest': playwrightVersion === latestImagePlaywrightVersion ? 'true' : 'false',
				'latest-node-version': latestNodeVersion,
				'supports-arm64': arm64UnsupportedImages.has(imageName) ? 'false' : 'true',
			});
		}
	}
}

assertMatrixFitsJobLimit(
	matrix.include.length,
	[...playwrightVersionsToBuild, ...camoufoxPlaywrightVersions],
	supportedNodeVersions.length * imageNames.length,
);

console.log(JSON.stringify(matrix));

if (!versionOverride) {
	await updateCacheState('node:playwright', cacheParams);
}
