import { type Request, type Response } from "express";

import * as auditService from "../audit/audit.service";
import { type RequestUser } from "../common/interfaces/request-user.interface";
import * as franchiseService from "../franchises/franchises.service";
import { gamePlatinumSerializer } from "../game-platinum/game-platinum.serializer";
import * as gamePlatinumService from "../game-platinum/game-platinum.service";
import * as moodTagsService from "../mood-tags/mood-tags.service";
import { findFullPremiumUserIds } from "../premium-access/services/premium-access.service";
import { type MarkCompilationDto } from "./dtos/mark-compilation.dto";
import { type RefreshExternalDataDto } from "./dtos/refresh-external-data.dto";
import { type RegisterGameDto } from "./dtos/register-game.dto";
import { type SplitGameDto } from "./dtos/split-game.dto";
import { type UpdateGameDto } from "./dtos/update-game.dto";
import * as gameDomainError from "./errors/games.domain-error";
import {
	compilationItemSerializer,
	gameAdminListSerializer,
	gameExternalMatchSerializer,
	gameFriendActivitySerializer,
	gameListSerializer,
	gameListSummarySerializer,
	gamePlayerSerializer,
	gameSerializer,
	gameShowcaseSerializer
} from "./games.serializer";
import * as gameService from "./games.service";
import { type DeleteGameQuery } from "./schemas/delete-game-query.schema";
import { type GameCodeParam } from "./schemas/game-code-params.schema";
import { type GameExternalParam } from "./schemas/game-external-params.schema";
import { type GameIdParam } from "./schemas/game-id-params.schema";
import { type GameSearchQuery } from "./schemas/game-search-query.schema";
import { type GamesQuery } from "./schemas/games-query.schema";
import { type LatestReviewedQuery } from "./schemas/latest-reviewed-query.schema";
import * as gamesProfileService from "./services/games-profile.service";
import { mapGamesQueryToOptions } from "./utils/map-games-query-to-options.util";

export async function getGameByCode(request: Request, response: Response) {
	const params = request.locals.params as GameCodeParam;
	const user = request.locals.user as RequestUser | undefined;

	const { code } = params;

	const game = await gameService.findGameByCode(code);
	if (!game) throw gameDomainError.gameNotFound();

	const gamePlain = game.get({ plain: true });
	const [userMoodTags, franchiseTracked, platinum] = await Promise.all([
		user ? moodTagsService.findTagsByGame(user.id, game.id) : [],
		user && game.franchiseId
			? franchiseService.isTrackingFranchise(user.id, game.franchiseId)
			: Promise.resolve(false),
		user
			? gamePlatinumService.findPlatinumByUserAndGame(user.id, game.id)
			: Promise.resolve(null)
	]);

	const data = {
		game: {
			...gameSerializer(gamePlain),
			userMoodTags,
			userPlatinum: platinum ? gamePlatinumSerializer(platinum) : null,
			franchiseTracked
		}
	};
	return response.status(200).json({ data });
}

export async function getGamesByExternalId(
	request: Request,
	response: Response
) {
	const { source, externalId } = request.locals.params as GameExternalParam;

	const games = await gameService.findActiveGamesByExternalId(
		source,
		externalId
	);
	if (games.length === 0) throw gameDomainError.gameNotFound();

	const data = {
		games: games.map(game =>
			gameExternalMatchSerializer(game.get({ plain: true }))
		)
	};
	return response.status(200).json({ data });
}

export async function getAllGames(request: Request, response: Response) {
	const query = request.locals.query as GamesQuery;
	const options = mapGamesQueryToOptions(query);
	const { games, total } = await gameService.findAll(options);

	const gamesPlain = games.map(game => game.get({ plain: true }));

	const serialize = query.detailed
		? gameAdminListSerializer
		: gameListSerializer;

	const data = {
		games: gamesPlain.map(g => serialize(g)),
		total,
		limit: query.limit,
		offset: query.offset
	};
	return response.status(200).json({ data });
}

export async function getLatestReviewedGames(
	request: Request,
	response: Response
) {
	const query = request.locals.query as LatestReviewedQuery;
	const games = await gameService.findLatestReviewed(query.limit);
	const gamesPlain = games.map(game => game.get({ plain: true }));

	const data = { games: gamesPlain.map(g => gameListSerializer(g)) };
	return response.status(200).json({ data });
}

export async function getShowcaseGames(_request: Request, response: Response) {
	const games = await gameService.findShowcaseGames();

	const data = gameShowcaseSerializer(games);
	return response.status(200).json({ data });
}

export async function searchGames(request: Request, response: Response) {
	const query = request.locals.query as GameSearchQuery;

	if (query.local_only) {
		const games = await gameService.searchGamesLocal(query.search);
		const data = {
			games: games
				.map(g => g.get({ plain: true }))
				.map(g => gameSerializer(g))
		};
		return response.status(200).json({ data });
	}

	const { games, importedIds, onlineSearchAvailable, onlineSearchSource } =
		await gameService.searchGames(query.search, query.force_online);
	const data = {
		games: games
			.map(g => g.get({ plain: true }))
			.map(g =>
				gameSerializer(g, { justImported: importedIds.has(g.id) })
			),
		...(onlineSearchAvailable !== undefined && { onlineSearchAvailable }),
		...(onlineSearchSource && { onlineSearchSource })
	};
	return response.status(200).json({ data });
}

export async function postGame(request: Request, response: Response) {
	const registerGameDto = request.locals.body as RegisterGameDto;
	const user = request.locals.user as RequestUser;

	const gameRegister = await gameService.registerGame(registerGameDto);
	auditService.record(user.id, "game_created", "game", gameRegister.id);

	const gamePlain = gameRegister.get({ plain: true });

	const data = { game: gameSerializer(gamePlain) };
	return response.status(201).json({ data });
}

export async function patchGame(request: Request, response: Response) {
	const params = request.locals.params as GameIdParam;
	const updateGameDto = request.locals.body as UpdateGameDto;
	const user = request.locals.user as RequestUser;

	const { id } = params;

	const game = await gameService.updateGame(id, updateGameDto);
	auditService.record(user.id, "game_edited", "game", id);

	const gamePlain = game.get({ plain: true });

	const data = { game: gameSerializer(gamePlain) };
	return response.status(200).json({ data });
}

export async function postRefreshExternalData(
	request: Request,
	response: Response
) {
	const params = request.locals.params as GameIdParam;
	const body = request.locals.body as RefreshExternalDataDto;
	const user = request.locals.user as RequestUser;

	const refreshed = await gameService.refreshGameExternalData(
		params.id,
		body.sources
	);
	if (!refreshed) throw gameDomainError.gameNotFound();
	auditService.record(
		user.id,
		"game_external_data_refreshed",
		"game",
		params.id
	);

	const data = {
		game: gameSerializer(refreshed.game.get({ plain: true })),
		results: refreshed.results
	};
	return response.status(200).json({ data });
}

export async function putCompilationItems(
	request: Request,
	response: Response
) {
	const params = request.locals.params as GameIdParam;
	const body = request.locals.body as MarkCompilationDto;
	const user = request.locals.user as RequestUser;

	const items = await gameService.setCompilationItems(params.id, body.items);
	auditService.record(user.id, "game_compilation_set", "game", params.id);

	const data = { items: items.map(compilationItemSerializer) };
	return response.status(200).json({ data });
}

export async function deleteCompilation(request: Request, response: Response) {
	const params = request.locals.params as GameIdParam;
	const user = request.locals.user as RequestUser;

	await gameService.clearCompilation(params.id);
	auditService.record(user.id, "game_compilation_cleared", "game", params.id);

	return response.sendStatus(204);
}

export async function postSplitGame(request: Request, response: Response) {
	const params = request.locals.params as GameIdParam;
	const body = request.locals.body as SplitGameDto;
	const user = request.locals.user as RequestUser;

	const games = await gameService.splitGame(params.id, body.variants);
	auditService.record(user.id, "game_split", "game", params.id);

	const data = {
		games: games.map(g => gameSerializer(g.get({ plain: true })))
	};
	return response.status(200).json({ data });
}

export async function deleteGame(request: Request, response: Response) {
	const gameIdParam = request.locals.params as GameIdParam;
	const { hard } = request.locals.query as DeleteGameQuery;
	const user = request.locals.user as RequestUser;
	const { id } = gameIdParam;

	if (hard) {
		await gameService.hardDeleteGame(id);
		auditService.record(user.id, "game_deleted", "game", id);
	} else {
		await gameService.deactivateGame(id);
		auditService.record(user.id, "game_deactivated", "game", id);
	}

	return response.sendStatus(204);
}

export async function reactivateGame(request: Request, response: Response) {
	const gameIdParam = request.locals.params as GameIdParam;
	const user = request.locals.user as RequestUser;
	const { id } = gameIdParam;

	const ok = await gameService.reactivateGame(id);
	if (!ok) throw gameDomainError.gameNotFound();

	auditService.record(user.id, "game_reactivated", "game", id);
	return response.sendStatus(204);
}

export async function getGameLists(request: Request, response: Response) {
	const params = request.locals.params as GameIdParam;
	const user = request.locals.user as RequestUser;

	const bundle = await gamesProfileService.getListsForGame(
		user.id,
		params.id
	);

	const data = {
		lists: bundle.lists.map(gameListSummarySerializer),
		myLists: bundle.myLists
	};
	return response.status(200).json({ data });
}

export async function getGameFriendsActivity(
	request: Request,
	response: Response
) {
	const params = request.locals.params as GameIdParam;
	const user = request.locals.user as RequestUser;

	const entries = await gamesProfileService.getFriendsActivityForGame(
		user.id,
		params.id
	);
	const premiumUserIds = await findFullPremiumUserIds(
		entries.flatMap(entry => (entry.User ? [entry.User] : []))
	);

	const data = {
		friends: entries.map(entry =>
			gameFriendActivitySerializer(
				entry,
				premiumUserIds.has(entry.userId)
			)
		)
	};
	return response.status(200).json({ data });
}

export async function getGamePlayers(request: Request, response: Response) {
	const params = request.locals.params as GameIdParam;
	const user = request.locals.user as RequestUser;

	const entries = await gamesProfileService.getPlayersForGame(
		user.id,
		params.id
	);
	const premiumUserIds = await findFullPremiumUserIds(
		entries.flatMap(entry => (entry.User ? [entry.User] : []))
	);

	const data = {
		players: entries.map(entry =>
			gamePlayerSerializer(entry, premiumUserIds.has(entry.userId))
		)
	};
	return response.status(200).json({ data });
}
