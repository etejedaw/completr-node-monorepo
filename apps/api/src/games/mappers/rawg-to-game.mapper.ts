import { type RawgGameDetail } from "../../rawg/rawg.interface";
import {
	type GameScoreEntry,
	type GameTimeEntry,
	type RawgMappedData
} from "../games.interface";
import { keepEnglishDescription } from "../utils/keep-english-description.util";
import { RAWG_SCORE_EXTRACTORS } from "./extractors/rawg-score.extractors";
import { RAWG_TIME_EXTRACTORS } from "./extractors/rawg-time.extractors";
import { extractSourceValues } from "./extractors/source-value-extractor";
import { mapRawgGenreSlugs } from "./rawg-genre.map";
import { mapRawgPlatformSlugs } from "./rawg-platform.map";
import { mapRawgTagSlugsToGenres } from "./rawg-tag-genre.map";

export function rawgToGameMapper(rawgGame: RawgGameDetail): RawgMappedData {
	return {
		game: {
			title: rawgGame.name,
			description: mapDescription(rawgGame.description_raw),
			releaseAt: rawgGame.released ?? undefined,
			backgroundUrl: rawgGame.background_image ?? undefined,
			platforms: mapPlatforms(rawgGame.platforms),
			genres: []
		},
		enrichment: {
			scores: mapScores(rawgGame),
			times: mapTimes(rawgGame),
			genreSlugs: mapGenres(rawgGame)
		}
	};
}

function mapDescription(description: string | null): string | undefined {
	return description === null
		? undefined
		: keepEnglishDescription(description);
}

function mapScores(rawgGame: RawgGameDetail): GameScoreEntry[] {
	return extractSourceValues(RAWG_SCORE_EXTRACTORS, rawgGame).map(
		({ source, value }) => ({ source, score: value })
	);
}

function mapTimes(rawgGame: RawgGameDetail): GameTimeEntry[] {
	return extractSourceValues(RAWG_TIME_EXTRACTORS, rawgGame).map(
		({ source, value }) => ({ source, duration: value })
	);
}

function mapPlatforms(platforms: RawgGameDetail["platforms"]): string[] {
	const slugs = platforms.map(p => p.platform.slug);
	return mapRawgPlatformSlugs(slugs);
}

function mapGenres(rawgGame: RawgGameDetail): string[] {
	const fromGenres = mapRawgGenreSlugs(rawgGame.genres.map(g => g.slug));
	const tagSlugs = (rawgGame.tags ?? [])
		.filter(t => !t.language || t.language === "eng")
		.map(t => t.slug);
	const fromTags = mapRawgTagSlugsToGenres(tagSlugs);
	return Array.from(new Set([...fromGenres, ...fromTags]));
}
