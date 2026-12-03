import { type CacheValues, needsToRunMatrixGeneration, updateCacheState } from '../../shared/cache.ts';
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

const puppeteerVersions = await fetchPackageVersions('puppeteer');
const apifyVersions = await fetchPackageVersions('apify');
const crawleeVersions = await fetchPackageVersions('crawlee');
const nodeRuntimeVersions = await fetchNodeRuntimeVersions(supportedNodeVersions);

if (!shouldUseLastFive) {
	console.warn('Testing with only the latest version of puppeteer to speed up CI');
}

const latestFivePuppeteerVersions = puppeteerVersions.slice(shouldUseLastFive ? -5 : -1);
const latestPuppeteerVersion = latestFivePuppeteerVersions.at(-1)!;
let latestApifyVersion = apifyVersions.at(-1)!;
let latestCrawleeVersion = await resolveCrawleeVersionForApify(latestApifyVersion, crawleeVersions);

console.error('Latest five versions', latestFivePuppeteerVersions);
console.error('Latest apify version', latestApifyVersion);
console.error('Latest crawlee version', latestCrawleeVersion);
console.error('Node runtime versions', nodeRuntimeVersions);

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
	PUPPETEER_VERSION: latestFivePuppeteerVersions,
	APIFY_VERSION: [latestApifyVersion],
	CRAWLEE_VERSION: [latestCrawleeVersion],
};

await setParametersForTriggeringUpdateWorkflowOnActorTemplates('node', latestPuppeteerVersion);

if (!(await needsToRunMatrixGeneration('node:puppeteer-chrome', cacheParams))) {
	console.error('Matrix generation is not needed, exiting.');

	console.log(emptyMatrix);

	process.exit(0);
}

const matrix = {
	include: [] as {
		'image-name': 'node-puppeteer-chrome';
		'node-version': string;
		'puppeteer-version': string;
		'apify-version': string;
		'crawlee-version': string;
		'is-latest': 'true' | 'false';
		'latest-node-version': string;
	}[],
};

for (const nodeVersion of supportedNodeVersions) {
	for (const puppeteerVersion of latestFivePuppeteerVersions) {
		matrix.include.push({
			'image-name': 'node-puppeteer-chrome',
			'node-version': nodeVersion,
			'puppeteer-version': puppeteerVersion,
			'apify-version': `^${latestApifyVersion}`,
			'crawlee-version': `^${latestCrawleeVersion}`,
			'is-latest': puppeteerVersion === latestPuppeteerVersion ? 'true' : 'false',
			'latest-node-version': latestNodeVersion,
		});
	}
}

console.log(JSON.stringify(matrix));

await updateCacheState('node:puppeteer-chrome', cacheParams);
