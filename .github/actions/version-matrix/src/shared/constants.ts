import { appendFile } from 'node:fs/promises';

export const supportedPythonVersions = ['3.10', '3.11', '3.12', '3.13', '3.14', '3.15'];

export const supportedNodeVersions = ['22', '24', '26'];

export const shouldUseLastFive = process.env.SHOULD_USE_LAST_FIVE === 'true';

export const emptyMatrix = JSON.stringify({ include: [] });

/**
 * The version of Python to be considered as the "default" version for the built image tags.
 */
export const latestPythonVersion = '3.14';

/**
 * The version of Node to be considered as the "default" version for the built image tags.
 */
export const latestNodeVersion = '24';

/**
 * Writes the parameters the release workflow sends to actor-templates as a `repository_dispatch`.
 *
 * Camoufox and Camoucat module versions are separate from `moduleVersion` on purpose. They support subsets of the
 * Playwright releases, so their images may be built with older Playwright versions than the other images in the same
 * matrix. Sending one version for both would tell actor-templates to pin an image tag that was never built. Each is
 * left unset when its image is not part of this matrix run.
 */
export async function setParametersForTriggeringUpdateWorkflowOnActorTemplates(
	runtime: 'python' | 'node',
	moduleVersion?: string,
	camoufoxModuleVersion?: string,
	camoucatModuleVersion?: string,
) {
	let latestRuntimeVersion: string;

	switch (runtime) {
		case 'python':
			latestRuntimeVersion = latestPythonVersion;
			break;
		case 'node':
			latestRuntimeVersion = latestNodeVersion;
			break;
	}

	const output = [
		`latest-runtime-version=${latestRuntimeVersion}`,
		...(moduleVersion ? [`latest-module-version=${moduleVersion}`] : []),
		...(camoufoxModuleVersion ? [`latest-camoufox-module-version=${camoufoxModuleVersion}`] : []),
		...(camoucatModuleVersion ? [`latest-camoucat-module-version=${camoucatModuleVersion}`] : []),
		'',
	].join('\n');

	if (!process.env.GITHUB_OUTPUT) {
		console.error('GITHUB_OUTPUT is not set');

		console.error(`Would have appended the following to the output:\n${output}`);

		return;
	}

	await appendFile(process.env.GITHUB_OUTPUT!, output);
}
