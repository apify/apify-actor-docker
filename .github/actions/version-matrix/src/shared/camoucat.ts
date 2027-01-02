import { satisfies } from 'semver';
import {
	fetchPackageVersion,
	fetchPackageVersions,
	findRequirementSpecifierSet,
	pythonSpecifierSetToSemverRange,
} from './pypi.ts';

/**
 * Camoucat declares its Camoucore version, and Camoucore declares the supported Playwright range.
 * Resolve both declarations so the image uses a compatible Playwright version.
 */
export async function resolveCamoucatPlaywrightVersions(camoucatVersion: string, playwrightVersions: string[]) {
	try {
		const { info: camoucatInfo } = await fetchPackageVersion('camoucat', camoucatVersion);
		const camoucoreSpecifierSet = findRequirementSpecifierSet(camoucatInfo.requires_dist ?? [], 'camoucore');

		if (camoucoreSpecifierSet === undefined) {
			throw new Error(`camoucat==${camoucatVersion} does not declare a camoucore dependency`);
		}

		const camoucoreRange = pythonSpecifierSetToSemverRange(camoucoreSpecifierSet);
		const camoucoreVersions = await fetchPackageVersions('camoucore');
		const camoucoreVersion = camoucoreVersions.filter((version) => satisfies(version, camoucoreRange)).at(-1);

		if (camoucoreVersion === undefined) {
			throw new Error(`No Camoucore version satisfies ${camoucoreRange}`);
		}

		const { info: camoucoreInfo } = await fetchPackageVersion('camoucore', camoucoreVersion);
		const playwrightSpecifierSet = findRequirementSpecifierSet(camoucoreInfo.requires_dist ?? [], 'playwright');

		if (playwrightSpecifierSet === undefined) {
			throw new Error(`camoucore==${camoucoreVersion} does not declare a Playwright dependency`);
		}

		const range = pythonSpecifierSetToSemverRange(playwrightSpecifierSet);
		return { range, versions: playwrightVersions.filter((version) => satisfies(version, range)) };
	} catch (error) {
		console.error(
			`Failed to read the supported Playwright range from camoucat@${camoucatVersion}, the camoucat image will be skipped`,
			error,
		);

		return { range: undefined, versions: [] };
	}
}
