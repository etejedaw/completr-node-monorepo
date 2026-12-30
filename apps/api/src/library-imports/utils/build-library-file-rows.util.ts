import { ROW_TITLE_MAX_LENGTH } from "../library-imports.constants";
import { type LibraryFileRow } from "../library-imports.interface";

const STEAM_APP_ID_PATTERN = /^[1-9]\d{0,9}$/;

function toLibraryFileRow(
	title: string,
	rawSteamId: string,
	knownSteamIds: Set<string>
): LibraryFileRow {
	const steamId = STEAM_APP_ID_PATTERN.test(rawSteamId) ? rawSteamId : null;
	if (title === "")
		return { title, steamId, result: "invalid", reason: "missing_title" };
	if (steamId === null)
		return {
			title,
			steamId,
			result: "invalid",
			reason: "invalid_steam_id"
		};
	if (knownSteamIds.has(steamId))
		return { title, steamId, result: "duplicate", reason: null };

	knownSteamIds.add(steamId);
	return { title, steamId, result: "pending", reason: null };
}

export function buildLibraryFileRows(
	records: string[][],
	titleColumn: number,
	idColumn: number
): LibraryFileRow[] {
	const knownSteamIds = new Set<string>();
	return records.map(record =>
		toLibraryFileRow(
			(record[titleColumn] ?? "").trim().slice(0, ROW_TITLE_MAX_LENGTH),
			(record[idColumn] ?? "").trim(),
			knownSteamIds
		)
	);
}
