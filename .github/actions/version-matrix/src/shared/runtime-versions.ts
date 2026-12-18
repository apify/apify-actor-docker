import { compare, prerelease, valid } from 'semver';

const nodeDistUrl = 'https://nodejs.org/dist/index.json';
const pythonEndOfLifeUrl = 'https://endoflife.date/api/python.json';

// The official image variants our Dockerfiles build `FROM`; keep in sync with them.
const nodeImageVariants = ['alpine', 'trixie-slim'];
const pythonImageVariants = ['slim-trixie'];

/**
 * Checks that the official Docker Hub image exists for the version in every given variant.
 * Upstream releases land hours before their official images, and building in between pulls the previous version.
 */
async function isOfficialImagePublished(repository: string, version: string, variants: string[]): Promise<boolean> {
	for (const variant of variants) {
		const tag = `${version}-${variant}`;
		const response = await fetch(
			`https://hub.docker.com/v2/namespaces/library/repositories/${repository}/tags/${tag}`,
			{ headers: { 'user-agent': 'apify-actor-docker (+https://github.com/apify/apify-actor-docker)' } },
		);

		if (response.status === 404) {
			return false;
		}

		if (!response.ok) {
			throw new Error(`Failed to check the ${repository}:${tag} image on Docker Hub`, {
				cause: await response.text(),
			});
		}
	}

	return true;
}

interface NodeDistEntry {
	version: string;
}

/**
 * Fetches the latest minor.patch version for each given Node.js major version that already has its official
 * Docker images published. This is used to detect when a new minor/patch release of Node.js is available,
 * which should trigger an image rebuild even though the major version hasn't changed.
 */
export async function fetchNodeRuntimeVersions(majorVersions: string[]): Promise<string[]> {
	const response = await fetch(nodeDistUrl);

	if (!response.ok) {
		throw new Error('Failed to fetch Node.js distribution index', {
			cause: await response.text(),
		});
	}

	const entries: NodeDistEntry[] = await response.json();

	const result: string[] = [];

	for (const major of majorVersions) {
		const prefix = `v${major}.`;
		const matching = entries
			.filter((e) => e.version.startsWith(prefix))
			.map((e) => e.version.slice(1)) // Remove 'v' prefix
			.filter((v) => valid(v) !== null && prerelease(v) === null)
			.sort((a, b) => compare(b, a));

		if (matching.length === 0) {
			throw new Error(`No Node.js release found for major version ${major}`);
		}

		let latest: string | undefined;

		for (const version of matching) {
			if (await isOfficialImagePublished('node', version, nodeImageVariants)) {
				latest = version;
				break;
			}
		}

		if (!latest) {
			throw new Error(`No official Docker image found for Node.js major version ${major}`);
		}

		result.push(latest);
	}

	return result;
}

interface PythonEndOfLifeEntry {
	cycle: string;
	latest: string;
}

/**
 * Fetches the latest patch version for each given Python major.minor version that already has its official
 * Docker images published. This is used to detect when a new patch release of Python is available,
 * which should trigger an image rebuild even though the major.minor version hasn't changed.
 */
export async function fetchPythonRuntimeVersions(majorMinorVersions: string[]): Promise<string[]> {
	const response = await fetch(pythonEndOfLifeUrl);

	if (!response.ok) {
		throw new Error('Failed to fetch Python version info from endoflife.date', {
			cause: await response.text(),
		});
	}

	const entries: PythonEndOfLifeEntry[] = await response.json();

	const versionMap = new Map(entries.map((e) => [e.cycle, e.latest]));

	const result: string[] = [];

	for (const majorMinor of majorMinorVersions) {
		const latest = versionMap.get(majorMinor);

		if (!latest) {
			throw new Error(`No Python release found for version ${majorMinor}`);
		}

		// endoflife.date only lists the newest patch, and Python patch releases are numbered consecutively
		const [major, minor, patch] = latest.split('.').map(Number);
		let published: string | undefined;

		for (let candidate = patch; candidate >= 0; candidate--) {
			const version = `${major}.${minor}.${candidate}`;

			if (await isOfficialImagePublished('python', version, pythonImageVariants)) {
				published = version;
				break;
			}
		}

		if (!published) {
			throw new Error(`No official Docker image found for Python version ${majorMinor}`);
		}

		result.push(published);
	}

	return result;
}
