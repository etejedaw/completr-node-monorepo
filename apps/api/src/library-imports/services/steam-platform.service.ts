import * as platformsService from "../../platforms/platforms.service";
import * as libraryImportsServiceError from "../errors/library-imports.service-error";
import { STEAM_PLATFORM_CODE } from "../library-imports.constants";

export async function findSteamPlatform() {
	const platform =
		await platformsService.findPlatformByCode(STEAM_PLATFORM_CODE);
	if (!platform) throw libraryImportsServiceError.platformMissingError();
	return platform;
}
