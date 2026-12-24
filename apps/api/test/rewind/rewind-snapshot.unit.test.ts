import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { rewindViewToRewind } from "../../src/rewind/mappers/rewind-view-to-rewind.mapper";
import {
	type RewindOwner,
	type RewindStoredHighlights
} from "../../src/rewind/rewind.interface";
import { type RewindViewSource } from "../../src/rewind/rewind-freeze.interface";
import { type RewindRecord } from "../../src/rewind/rewind-record.interface";
import { type RewindRun } from "../../src/rewind/rewind-run.interface";
import { buildRewindView } from "../../src/rewind/utils/build-rewind-view.util";
import { buildRewindYears } from "../../src/rewind/utils/build-rewind-years.util";
import { listVisibleRewindYears } from "../../src/rewind/utils/list-visible-rewind-years.util";
import { resolveClosedRewindEdition } from "../../src/rewind/utils/resolve-closed-rewind-edition.util";
import {
	buildRun,
	calendarOn,
	editionOf,
	finishedRun,
	ownerVisibility,
	platinumGame,
	platinumGamesOf,
	publicPlatinumGame,
	visitorVisibility
} from "./rewind-run.builder";

const OWNER: RewindOwner = {
	username: "ana",
	name: "Ana",
	avatarUrl: null,
	role: "user"
};

const AFTER_CLOSING = new Date("2027-02-05T00:00:00.000Z");
const FROZEN_AT = "2027-02-05T00:10:00.000Z";

function recordOf(overrides: Partial<RewindRecord> = {}): RewindRecord {
	return {
		year: 2026,
		language: "es",
		includesPrivateRuns: true,
		includesNotes: false,
		generatedAt: new Date("2026-12-02T10:00:00.000Z"),
		regenerationsLeft: 1,
		graceUsed: false,
		aiRecap: null,
		aiRecapStatus: "none",
		aiRecapRequestedAt: null,
		premiumStats: null,
		premiumAccessKind: null,
		frozenAt: null,
		...overrides
	};
}

function viewSource(
	runs: RewindRun[],
	overrides: Partial<RewindViewSource> = {}
): RewindViewSource {
	return {
		record: recordOf(),
		owner: OWNER,
		runs,
		genres: [],
		platinumGames: platinumGamesOf(2),
		tagsByGame: new Map(),
		previousYearPlatinums: 1,
		calendar: calendarOn(AFTER_CLOSING, 2020, editionOf(2026)),
		visibility: ownerVisibility([2026]),
		design: "2026",
		frozenAt: FROZEN_AT,
		requireListedYear: false,
		...overrides
	};
}

void describe("buildRewindView", () => {
	void it("carries the games with title, cover, platform and genres, the options and the freeze date", () => {
		const runs = [
			finishedRun("hades", "2026-03-10"),
			finishedRun("hades", "2026-08-01", {
				platform: { name: "PlayStation 5", abbreviation: "PS5" }
			}),
			finishedRun("celeste", "2026-05-02", { platform: null })
		];

		const view = buildRewindView(
			viewSource(runs, {
				genres: [
					{ gameId: "id-hades", code: "rogue", name: "Roguelike" },
					{ gameId: "id-hades", code: "rogue", name: "Roguelike" },
					{ gameId: "id-hades", code: "action", name: "Action" }
				]
			})
		);

		assert.ok(view);
		assert.deepEqual(
			view.finishedGames.map(game => ({
				title: game.title,
				coverUrl: game.coverUrl,
				platformName: game.platformName,
				genres: game.genres
			})),
			[
				{
					title: "CELESTE",
					coverUrl: "https://img.test/celeste.jpg",
					platformName: null,
					genres: []
				},
				{
					title: "HADES",
					coverUrl: "https://img.test/hades.jpg",
					platformName: "PlayStation 5",
					genres: ["Roguelike", "Action"]
				}
			]
		);
		assert.deepEqual(view.options, {
			includesPrivateRuns: true,
			includesNotes: false
		});
		assert.equal(view.design, "2026");
		assert.equal(view.frozenAt, FROZEN_AT);
		assert.equal(view.language, "es");
		assert.equal(view.totals.platinums, 2);
		assert.equal(view.totals.finished, 2);
	});

	void it("compares with the previous year only when that year exists", () => {
		const current = finishedRun("hades", "2026-03-10");
		const previous = finishedRun("celeste", "2025-04-04");

		const withPrevious = buildRewindView(viewSource([current, previous]));
		const withoutPrevious = buildRewindView(viewSource([current]));
		const beforeSignUp = buildRewindView(
			viewSource([current, previous], {
				calendar: calendarOn(AFTER_CLOSING, 2026, editionOf(2026))
			})
		);

		assert.equal(withPrevious?.previousYearTotals?.finished, 1);
		assert.equal(withPrevious?.previousYearTotals?.platinums, 1);
		assert.equal(withoutPrevious?.previousYearTotals, null);
		assert.equal(beforeSignUp?.previousYearTotals, null);
	});

	void it("has no public view for a year without visible runs, but always an owner view", () => {
		const visitorView = buildRewindView(
			viewSource([finishedRun("hades", "2025-03-10")], {
				visibility: visitorVisibility([2026]),
				requireListedYear: true
			})
		);
		const ownerView = buildRewindView(viewSource([]));

		assert.equal(visitorView, null);
		assert.equal(ownerView?.totals.finished, 0);
		assert.deepEqual(ownerView?.finishedGames, []);
	});

	void it("stores the abandoned games of the year by their latest run, with platform and genres", () => {
		const runs = [
			buildRun("tunic", {
				status: "abandoned",
				finishedAt: "2026-02-01"
			}),
			buildRun("tunic", {
				status: "abandoned",
				finishedAt: "2026-10-05",
				platform: { name: "PC", abbreviation: "PC" }
			}),
			buildRun("inside", {
				status: "abandoned",
				finishedAt: "2026-04-04"
			}),
			buildRun("limbo", {
				status: "abandoned",
				finishedAt: "2025-12-31"
			}),
			finishedRun("hades", "2026-03-10")
		];

		const view = buildRewindView(
			viewSource(runs, {
				genres: [
					{ gameId: "id-tunic", code: "adventure", name: "Adventure" }
				]
			})
		);

		assert.deepEqual(
			view?.abandonedGames?.map(game => [
				game.title,
				game.finishedAt,
				game.platformName,
				game.genres
			]),
			[
				["INSIDE", "2026-04-04", "Switch", []],
				["TUNIC", "2026-10-05", "PC", ["Adventure"]]
			]
		);
		assert.equal(view?.abandonedGames?.length, view?.totals.abandoned);
		assert.deepEqual(
			view?.finishedGames.map(game => game.title),
			["HADES"]
		);
	});

	void it("stores an empty abandoned list when nothing was abandoned", () => {
		const view = buildRewindView(
			viewSource([finishedRun("hades", "2026-03-10")])
		);

		assert.deepEqual(view?.abandonedGames, []);
	});

	void it("stores the platinum games of the year with the count matching the list", () => {
		const platinumGames = platinumGamesOf(4);

		const view = buildRewindView(
			viewSource([finishedRun("hades", "2026-03-10")], { platinumGames })
		);

		assert.deepEqual(view?.platinumGames, platinumGames);
		assert.equal(view?.totals.platinums, view?.platinumGames?.length);
	});

	void it("drops the AI recap that is not ready and keeps the access kind only with premium content", () => {
		const view = buildRewindView(
			viewSource([finishedRun("hades", "2026-03-10")], {
				record: recordOf({
					aiRecapStatus: "failed",
					premiumAccessKind: "gift"
				})
			})
		);

		assert.equal(view?.aiRecap, null);
		assert.equal(view?.premiumAccessKind, null);
	});
});

void describe("persona and covers of the view", () => {
	void it("stores the persona with and without platinums and the covers of the year card", () => {
		const runs = [
			finishedRun("hades", "2026-03-10", { userRating: 3 }),
			finishedRun("celeste", "2026-05-02", { userRating: 5 }),
			finishedRun("tunic", "2025-01-01", { userRating: 5 })
		];

		const view = buildRewindView(
			viewSource(runs, { platinumGames: platinumGamesOf(3) })
		);

		assert.equal(view?.persona, "trophy-hunter");
		assert.equal(view?.personaWithoutPlatinums, "steady-player");
		assert.deepEqual(
			view?.covers.map(cover => cover.title),
			["CELESTE", "HADES"]
		);
	});

	void it("keeps one persona when the platinums do not decide it", () => {
		const view = buildRewindView(
			viewSource([finishedRun("hades", "2026-03-10")], {
				platinumGames: []
			})
		);

		assert.equal(view?.persona, view?.personaWithoutPlatinums);
	});
});

void describe("rewindViewToRewind", () => {
	const view = buildRewindView(
		viewSource(
			[
				finishedRun("hades", "2026-03-10", { releaseYear: 1998 }),
				finishedRun("celeste", "2025-04-04")
			],
			{ platinumGames: platinumGamesOf(3) }
		)
	)!;
	const live = {
		user: { ...OWNER, name: "Ana María" },
		isSpotlight: false,
		otherYears: [2025],
		ownerControls: null,
		premiumAccess: null,
		platinumsVisible: true,
		tagsVisible: true
	};

	void it("keeps the photo and takes the identity, navigation and controls live", () => {
		const rewind = rewindViewToRewind(view, live);

		assert.equal(rewind.user.name, "Ana María");
		assert.deepEqual(rewind.otherYears, [2025]);
		assert.equal(rewind.frozenAt, FROZEN_AT);
		assert.equal(rewind.design, "2026");
		assert.deepEqual(rewind.totals, view.totals);
		assert.deepEqual(Object.keys(rewind.finishedGames[0]!).sort(), [
			"backgroundUrl",
			"code",
			"coverUrl",
			"finishedAt",
			"gameId",
			"isPlatinumRun",
			"platformAbbreviation",
			"title"
		]);
		for (const key of [
			"previousYearTotals",
			"options",
			"covers",
			"personaWithoutPlatinums"
		])
			assert.equal(key in rewind, false);
	});

	void it("serves the classic stored in the photo", () => {
		assert.equal(view.highlights.classic?.code, "hades");
		assert.equal(
			rewindViewToRewind(view, live).highlights.classic?.releaseYear,
			1998
		);
	});

	void it("reads a photo frozen before the classic existed as one without it", () => {
		const highlightsBeforeClassic: RewindStoredHighlights = {
			...view.highlights
		};
		delete highlightsBeforeClassic.classic;

		const rewind = rewindViewToRewind(
			{ ...view, highlights: highlightsBeforeClassic },
			live
		);

		assert.equal(rewind.highlights.classic, null);
		assert.equal(rewind.highlights.topRated, view.highlights.topRated);
	});

	void it("serves the abandoned games of the photo with the same fields as the finished ones", () => {
		const withAbandoned = buildRewindView(
			viewSource([
				buildRun("tunic", {
					status: "abandoned",
					finishedAt: "2026-06-06"
				})
			])
		)!;

		const rewind = rewindViewToRewind(withAbandoned, live);

		assert.deepEqual(rewind.abandonedGames, [
			{
				gameId: "id-tunic",
				code: "tunic",
				title: "TUNIC",
				coverUrl: "https://img.test/tunic.jpg",
				backgroundUrl: "https://img.test/tunic-bg.jpg",
				finishedAt: "2026-06-06",
				platformAbbreviation: "NSW",
				isPlatinumRun: false
			}
		]);
	});

	void it("reads a photo frozen before the abandoned games existed as one without them", () => {
		const viewBeforeAbandoned = { ...view };
		delete viewBeforeAbandoned.abandonedGames;

		const rewind = rewindViewToRewind(viewBeforeAbandoned, live);

		assert.deepEqual(rewind.abandonedGames, []);
		assert.deepEqual(
			rewind.finishedGames.map(game => game.code),
			view.finishedGames.map(game => game.code)
		);
	});

	void it("serves the platinum games of the photo only to a viewer with access to them", () => {
		const withAccess = rewindViewToRewind(view, live);
		const withoutAccess = rewindViewToRewind(view, {
			...live,
			platinumsVisible: false
		});

		assert.deepEqual(
			withAccess.platinumGames,
			view.platinumGames?.map(publicPlatinumGame)
		);
		assert.equal(
			withAccess.platinumGames?.length,
			withAccess.totals.platinums
		);
		assert.equal(withoutAccess.platinumGames, null);
		assert.equal(withoutAccess.totals.platinums, null);
	});

	void describe("platinum run mark", () => {
		const earlierHadesRun = finishedRun("hades", "2026-02-02");
		const shownHadesRun = finishedRun("hades", "2026-07-07");
		const celesteRun = finishedRun("celeste", "2026-04-04");
		const tunicRun = finishedRun("tunic", "2026-05-05");
		const markedView = buildRewindView(
			viewSource([earlierHadesRun, shownHadesRun, celesteRun, tunicRun], {
				platinumGames: [
					platinumGame("hades", "2026-02-03", {
						backlogId: earlierHadesRun.id
					}),
					platinumGame("celeste", "2026-04-05", {
						backlogId: celesteRun.id
					}),
					platinumGame("tunic", "2026-05-06", { backlogId: null })
				]
			})
		)!;

		function markedCodes(rewind: {
			finishedGames: { code: string; isPlatinumRun: boolean }[];
		}) {
			return rewind.finishedGames
				.filter(game => game.isPlatinumRun)
				.map(game => game.code);
		}

		void it("stores the run of each game in the photo", () => {
			assert.deepEqual(
				markedView.finishedGames.map(game => [
					game.code,
					game.backlogId
				]),
				[
					["celeste", celesteRun.id],
					["tunic", tunicRun.id],
					["hades", shownHadesRun.id]
				]
			);
		});

		void it("marks only the shown run that holds the platinum, never a platinum without run", () => {
			assert.deepEqual(
				markedCodes(rewindViewToRewind(markedView, live)),
				["celeste"]
			);
		});

		void it("marks nothing for a viewer without access to the platinums", () => {
			assert.deepEqual(
				markedCodes(
					rewindViewToRewind(markedView, {
						...live,
						platinumsVisible: false
					})
				),
				[]
			);
		});

		void it("marks nothing in a photo frozen before the runs were stored", () => {
			const viewBeforeRuns = {
				...markedView,
				finishedGames: markedView.finishedGames.map(
					({ backlogId: _backlogId, ...game }) => game
				),
				platinumGames: markedView.platinumGames?.map(publicPlatinumGame)
			};

			assert.deepEqual(
				markedCodes(rewindViewToRewind(viewBeforeRuns, live)),
				[]
			);
		});
	});

	void it("reads a photo frozen before the platinum games existed as an empty list, still hidden without access", () => {
		const viewBeforePlatinumGames = { ...view };
		delete viewBeforePlatinumGames.platinumGames;

		const withAccess = rewindViewToRewind(viewBeforePlatinumGames, live);
		const withoutAccess = rewindViewToRewind(viewBeforePlatinumGames, {
			...live,
			platinumsVisible: false
		});

		assert.deepEqual(withAccess.platinumGames, []);
		assert.equal(withAccess.totals.platinums, 3);
		assert.equal(withoutAccess.platinumGames, null);
	});

	void it("serves the top tags of the photo only to a viewer with access to them, and an older photo as empty", () => {
		const taggedView = buildRewindView(
			viewSource(
				[
					finishedRun("hades", "2026-03-10"),
					finishedRun("celeste", "2026-04-10")
				],
				{
					tagsByGame: new Map([
						["id-hades", ["cozy"]],
						["id-celeste", ["cozy", "solo"]]
					])
				}
			)
		)!;
		const viewBeforeTags = { ...taggedView };
		delete viewBeforeTags.topTags;
		const withoutAccess = { ...live, tagsVisible: false };

		assert.deepEqual(rewindViewToRewind(taggedView, live).topTags, [
			{ name: "cozy", count: 2 }
		]);
		assert.equal(
			rewindViewToRewind(taggedView, withoutAccess).topTags,
			null
		);
		assert.deepEqual(rewindViewToRewind(viewBeforeTags, live).topTags, []);
		assert.equal(
			rewindViewToRewind(viewBeforeTags, withoutAccess).topTags,
			null
		);
	});

	void it("serves only the known fields of a photo entry that carries extra data", () => {
		const tampered = {
			...view,
			platinumGames: [
				{
					...platinumGame("tunic", "2026-05-05"),
					notes: "private note",
					backlogId: "run-0001"
				}
			]
		};

		const rewind = rewindViewToRewind(tampered, live);

		assert.deepEqual(rewind.platinumGames, [
			publicPlatinumGame(platinumGame("tunic", "2026-05-05"))
		]);
	});

	void it("serves the persona and totals without platinums to a viewer without access to them", () => {
		const withAccess = rewindViewToRewind(view, live);
		const withoutAccess = rewindViewToRewind(view, {
			...live,
			platinumsVisible: false
		});

		assert.equal(withAccess.persona, "trophy-hunter");
		assert.equal(withAccess.totals.platinums, 3);
		assert.equal(withoutAccess.persona, view.personaWithoutPlatinums);
		assert.equal(withoutAccess.totals.platinums, null);
		assert.equal(withoutAccess.totals.finished, view.totals.finished);
		assert.equal(view.totals.platinums, 3);
	});
});

void describe("listing frozen years", () => {
	const runs = [
		finishedRun("hades", "2024-03-10"),
		finishedRun("celeste", "2025-05-02")
	];
	const calendar = calendarOn(AFTER_CLOSING, 2020, editionOf(2026));

	void it("lists a frozen year by its snapshot even without live runs, and hides one without a view", () => {
		const visibility = {
			...visitorVisibility([2024, 2025, 2026]),
			frozenYearListing: new Map([
				[2026, true],
				[2025, false]
			])
		};

		assert.deepEqual(
			listVisibleRewindYears(runs, calendar, visibility),
			[2026, 2024]
		);
	});

	void it("keeps live years live for the owner, generated or not", () => {
		const visibility = {
			...ownerVisibility([2026]),
			frozenYearListing: new Map([[2026, true]])
		};

		assert.deepEqual(
			listVisibleRewindYears(runs, calendar, visibility),
			[2026, 2025, 2024]
		);
	});

	void it("summarizes a frozen year from its snapshot and a live one from the runs", () => {
		const frozenView = buildRewindView(
			viewSource(
				[
					finishedRun("tunic", "2026-02-02"),
					finishedRun("gris", "2026-04-04")
				],
				{ platinumGames: platinumGamesOf(3) }
			)
		)!;
		const source = {
			runs,
			genres: [],
			platinumsByYear: new Map([[2025, null]]),
			calendar,
			visibility: {
				...visitorVisibility([2025, 2026]),
				frozenYearListing: new Map([[2026, true]])
			},
			frozenViews: new Map([[2026, frozenView]]),
			platinumsVisible: false,
			generationAccess: null
		};

		const { years } = buildRewindYears(source);
		const withPlatinums = buildRewindYears({
			...source,
			platinumsVisible: true
		});

		assert.deepEqual(
			years.map(summary => [
				summary.year,
				summary.finishedCount,
				summary.persona,
				summary.covers.map(cover => cover.title)
			]),
			[
				[
					2026,
					2,
					frozenView.personaWithoutPlatinums,
					["GRIS", "TUNIC"]
				],
				[2025, 1, "steady-player", ["CELESTE"]]
			]
		);
		assert.equal(withPlatinums.years[0]?.persona, "trophy-hunter");
	});
});

void describe("resolveClosedRewindEdition", () => {
	const edition = editionOf(2026);

	void it("is closed from 00:00 UTC of the day after closesAt", () => {
		const lastInstant = new Date("2027-01-31T23:59:59.999Z");
		const firstInstant = new Date("2027-02-01T00:00:00.000Z");

		assert.equal(
			resolveClosedRewindEdition({ today: lastInstant, edition }),
			null
		);
		assert.equal(
			resolveClosedRewindEdition({ today: firstInstant, edition }),
			edition
		);
	});

	void it("is never closed without an edition or while it is open", () => {
		assert.equal(
			resolveClosedRewindEdition({ today: AFTER_CLOSING, edition: null }),
			null
		);
		assert.equal(
			resolveClosedRewindEdition({
				today: new Date("2026-12-01T00:00:00.000Z"),
				edition
			}),
			null
		);
	});
});
