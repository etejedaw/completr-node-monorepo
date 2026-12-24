import { randomUUID } from "node:crypto";

import { hashPassword } from "../../src/auth/services/password.service";
import { Backlog, type BacklogStatus } from "../../src/backlog/backlog.model";
import { Franchise } from "../../src/franchises/franchise.model";
import { GameScore } from "../../src/game-scores/game-score.model";
import { GameShelf } from "../../src/game-shelf/game-shelf.model";
import {
	GameTime,
	type TimeSource
} from "../../src/game-times/game-time.model";
import { Game } from "../../src/games/game.model";
import { List } from "../../src/lists/list.model";
import { UserGameTag } from "../../src/mood-tags/user-game-tag.model";
import { toTagCode } from "../../src/mood-tags/utils/to-tag-code.util";
import { Platform } from "../../src/platforms/platform.model";
import { RewindEdition } from "../../src/rewind-editions/rewind-edition.model";
import { type RewindEditionRecord } from "../../src/rewind-editions/rewind-editions.interface";
import { SavedFilter } from "../../src/saved-filters/saved-filter.model";
import { ScoreSource } from "../../src/score-sources/score-source.model";
import { User } from "../../src/users/user.model";
import { type UserRole } from "../../src/users/user-role.type";
import { Wishlist } from "../../src/wishlist/wishlist.model";

export const DEFAULT_PASSWORD = "Passw0rd!";

let defaultPasswordHash: Promise<string> | undefined;

function uniqueSuffix() {
	return randomUUID().replaceAll("-", "").slice(0, 10);
}

function hashedDefaultPassword() {
	defaultPasswordHash ??= hashPassword(DEFAULT_PASSWORD);
	return defaultPasswordHash;
}

interface UserOverrides {
	role?: UserRole;
	username?: string;
	email?: string;
	password?: string;
	isActive?: boolean;
}

export async function createUser(overrides: UserOverrides = {}) {
	const suffix = uniqueSuffix();
	const password = overrides.password
		? await hashPassword(overrides.password)
		: await hashedDefaultPassword();

	return User.create({
		username: overrides.username ?? `u_${suffix}`,
		email: overrides.email ?? `user_${suffix}@completr.test`,
		password,
		name: `User ${suffix}`,
		role: overrides.role ?? "user",
		isActive: overrides.isActive ?? true
	});
}

export function createPlatform() {
	const suffix = uniqueSuffix();
	return Platform.create({
		name: `Platform ${suffix}`,
		code: `platform-${suffix}`,
		abbreviation: suffix.slice(0, 10).toUpperCase(),
		manufacturer: "Completr Test"
	});
}

export function createGame(
	overrides: { title?: string; isActive?: boolean } = {}
) {
	const suffix = uniqueSuffix();
	const title = overrides.title ?? `Game ${suffix}`;
	return Game.create({
		title,
		code: `game-${suffix}`,
		isActive: overrides.isActive ?? true
	});
}

export function createScoreSource(
	overrides: { code?: string; scale?: number; priority?: number } = {}
) {
	return ScoreSource.create({
		code: overrides.code ?? `source-${uniqueSuffix()}`,
		name: "Test Source",
		scale: overrides.scale ?? 100,
		priority: overrides.priority ?? 100
	});
}

export function createGameScore(gameId: string, source: string, score: number) {
	return GameScore.create({ gameId, source, score });
}

export function createGameTime(
	gameId: string,
	source: TimeSource,
	duration: number
) {
	return GameTime.create({ gameId, source, duration });
}

export function createList(
	userId: string,
	scoreSource: string,
	overrides: { name?: string; isPublic?: boolean } = {}
) {
	return List.create({
		userId,
		name: overrides.name ?? `List ${uniqueSuffix()}`,
		isPublic: overrides.isPublic ?? false,
		scoreSource,
		durationSource: "hltb"
	});
}

export function createBacklog(
	userId: string,
	gameId: string,
	platformId: string,
	overrides: {
		status?: BacklogStatus;
		score?: number;
		duration?: number;
	} = {}
) {
	return Backlog.create({
		userId,
		gameId,
		platformId,
		status: overrides.status ?? "not_started",
		score: overrides.score ?? 4,
		duration: overrides.duration ?? 10
	});
}

export function createShelfEntries(
	userId: string,
	gameId: string,
	platformId: string,
	count: number
) {
	return GameShelf.bulkCreate(
		Array.from({ length: count }, () => ({ userId, gameId, platformId }))
	);
}

export function createFranchise(overrides: { name?: string } = {}) {
	const suffix = uniqueSuffix();
	return Franchise.create({
		name: overrides.name ?? `Franchise ${suffix}`,
		code: `franchise-${suffix}`
	});
}

export function createGameTags(userId: string, gameId: string, tags: string[]) {
	return UserGameTag.bulkCreate(
		tags.map(tag => ({ userId, gameId, tag, code: toTagCode(tag) }))
	);
}

export async function createFranchiseGame(
	franchiseId: string,
	overrides: { isActive?: boolean; releaseAt?: Date } = {}
) {
	const game = await createGame({ isActive: overrides.isActive });
	return game.update({ franchiseId, releaseAt: overrides.releaseAt });
}

export function createSavedFilter(
	userId: string,
	overrides: { name?: string; position?: number } = {}
) {
	return SavedFilter.create({
		userId,
		name: overrides.name ?? `Filter ${uniqueSuffix()}`,
		filters: {},
		position: overrides.position ?? 1
	});
}

export function createWishlistEntries(
	userId: string,
	gameIds: string[],
	platformId: string | null = null
) {
	return Wishlist.bulkCreate(
		gameIds.map((gameId, index) => ({
			userId,
			gameId,
			platformId,
			position: index + 1
		}))
	);
}

export function createRewindEdition(
	year: number,
	overrides: Partial<RewindEditionRecord> = {}
) {
	return RewindEdition.create({
		year,
		opensAt: `${year}-12-01`,
		closesAt: `${year + 1}-01-31`,
		graceStartsAt: `${year + 1}-01-01`,
		graceEndsAt: `${year + 1}-01-07`,
		design: "2026",
		premiumRegenerations: 0,
		giftRegenerations: 0,
		...overrides
	});
}
