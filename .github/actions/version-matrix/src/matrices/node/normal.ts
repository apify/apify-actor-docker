import { type CacheValues, needsToRunMatrixGeneration, updateCacheState } from '../../shared/cache.ts';
import {
	emptyMatrix,
	latestNodeVersion,
	setParametersForTriggeringUpdateWorkflowOnActorTemplates,
	supportedNodeVersions,
} from '../../shared/constants.ts';
import { resolveCrawleeVersionForApify } from '../../shared/crawlee.ts';
import { fetchPackageVersions } from '../../shared/npm.ts';
import { fetchNodeRuntimeVersions } from '../../shared/runtime-versions.ts';

const apifyVersions = await fetchPackageVersions('apify');
const crawleeVersions = await fetchPackageVersions('crawlee');
const nodeRuntimeVersions = await fetchNodeRuntimeVersions(supportedNodeVersions);

let latestApifyVersion = apifyVersions.at(-1)!;
let latestCrawleeVersion = await resolveCrawleeVersionForApify(latestApifyVersion, crawleeVersions);

console.error('Latest crawlee version:', latestCrawleeVersion);
console.error('Latest apify version:', latestApifyVersion);
console.error('Node runtime versions:', nodeRuntimeVersions);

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
	APIFY_VERSION: [latestApifyVersion],
	CRAWLEE_VERSION: [latestCrawleeVersion],
};

await setParametersForTriggeringUpdateWorkflowOnActorTemplates('node');

if (!(await needsToRunMatrixGeneration('node:normal', cacheParams))) {
	console.error('Matrix generation is not needed, exiting.');

	console.log(emptyMatrix);

	process.exit(0);
}

const matrix = {
	include: [] as {
		'image-name': 'node';
		'node-version': string;
		'apify-version': string;
		'crawlee-version': string;
		'latest-node-version': string;
	}[],
};

for (const nodeVersion of supportedNodeVersions) {
	matrix.include.push({
		'image-name': 'node',
		'node-version': nodeVersion,
		// Node uses semver ranges for the versions
		'apify-version': `^${latestApifyVersion}`,
		'crawlee-version': `^${latestCrawleeVersion}`,
		'latest-node-version': latestNodeVersion,
	});
}

console.log(JSON.stringify(matrix));

await updateCacheState('node:normal', cacheParams);
