import { DomainError } from "../../common/errors/domain-error";

const MODULE_NAME = "MoodTags Module";

export function gameNotFound(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_GAME_NOT_FOUND",
		"Game not found",
		context
	);
}

export function tooManyTags(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_TOO_MANY",
		"Too many mood tags for a single game",
		context
	);
}

export function tagNotFound(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_TAG_NOT_FOUND",
		"Mood tag not found for this user",
		context
	);
}

export function invalidTag(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_INVALID_TAG",
		"Invalid mood tag value",
		context
	);
}

export function unreadableTag(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_UNREADABLE_TAG",
		"A tag needs at least one letter, number or emoji",
		context
	);
}

export function limitReached(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_LIMIT_REACHED",
		"Tag limit reached for free plan",
		context
	);
}

export function tooManyFavorites(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_TOO_MANY_FAVORITES",
		"Too many favorite mood tags",
		context
	);
}

export function duplicatedFavorite(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_DUPLICATED_FAVORITE",
		"The same mood tag appears twice among favorites",
		context
	);
}

export function unknownFavoriteTag(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_FAVORITE_UNKNOWN_TAG",
		"A favorite must be one of your mood tags",
		context
	);
}

export function moodTagsInternalError(context?: Record<string, unknown>) {
	return new DomainError(
		MODULE_NAME,
		"MOOD_TAGS_INTERNAL_ERROR",
		"Unexpected MoodTags Service error",
		context
	);
}
