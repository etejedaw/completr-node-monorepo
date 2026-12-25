import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import {
	ApplicationRef,
	ChangeDetectionStrategy,
	Component
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { RouterOutlet } from "@angular/router";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../environments/environment";
import { type BacklogEntry } from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { UiToastContainer } from "../../../shared/ui";
import { GameDetail } from "./game-detail";

@Component({
	selector: "app-game-detail-host",
	imports: [RouterOutlet, UiToastContainer],
	template: `<router-outlet /><ui-toast-container />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class GameDetailHost {}

const api = environment.apiUrl;
const viewer = {
	id: "u1",
	username: "ada",
	email: "ada@example.com",
	role: "user"
};
const platform = { id: "p1", name: "PC", abbreviation: "PC" };

const hades = {
	id: "g1",
	code: "hades",
	title: "Hades",
	isDlc: false,
	platforms: [platform],
	genres: [],
	scores: [{ source: "metacritic", score: 93 }],
	times: [{ source: "hltb", duration: 22 }],
	dlcs: [],
	parentGame: null,
	externalLinks: []
};

const metroidSaga = { id: "f1", name: "Metroid", code: "metroid" };
const NETWORK_ERROR = 0;

describe("GameDetail interaction", () => {
	let httpTesting: HttpTestingController;
	let runs: BacklogEntry[];
	let favoriteIds: string[];
	let wishlistIds: string[];
	let myLists: {
		id: string;
		name: string;
		isPublic: boolean;
		contains: boolean;
	}[];
	let sagaTracked: boolean;
	let sagaExists: boolean;
	let sagaName: string;
	let sagaTrackCalls: string[];
	let sagaTrackFailures: number[];
	let externalLinks: { source: string; externalId: string }[];
	const createdRuns: unknown[] = [];
	const listUpdates: string[][] = [];
	const wishlistAdds: unknown[] = [];

	function gameLists() {
		return { data: { lists: [], myLists } };
	}

	function answer(req: TestRequest) {
		const { method, url, body } = req.request;
		if (url === `${api}/users/me`)
			return req.flush({ data: { user: viewer } });
		if (method === "GET" && url === `${api}/games/hades`)
			return req.flush({
				data: {
					game: {
						...hades,
						externalLinks,
						franchise: sagaExists
							? { ...metroidSaga, name: sagaName }
							: null,
						franchiseTracked: sagaExists && sagaTracked
					}
				}
			});
		if (url === `${api}/franchises/metroid/track`) {
			sagaTrackCalls.push(method);
			const failure = sagaTrackFailures.shift();
			if (failure === NETWORK_ERROR)
				return req.error(new ProgressEvent("error"));
			if (failure !== undefined)
				return req.flush(null, {
					status: failure,
					statusText: "Error"
				});
			sagaTracked = method === "POST";
			return req.flush(null, { status: 204, statusText: "No Content" });
		}
		if (method === "PUT" && url === `${api}/games/g1/lists`) {
			const listIds = body.listIds as string[];
			listUpdates.push(listIds);
			myLists = myLists.map(list => ({
				...list,
				contains: listIds.includes(list.id)
			}));
			return req.flush(gameLists());
		}
		if (url === `${api}/games/g1/lists`) return req.flush(gameLists());
		if (url === `${api}/games/g1/reviews`)
			return req.flush({ data: { reviews: [] } });
		if (url === `${api}/score-sources`)
			return req.flush({
				data: {
					sources: [
						{ code: "metacritic", name: "Metacritic", scale: 100 }
					]
				}
			});
		if (url === `${api}/users/me/favorites/game-ids`)
			return req.flush({ data: { gameIds: favoriteIds } });
		if (method === "PUT" && url === `${api}/users/me/favorites`) {
			favoriteIds = body.gameIds;
			return req.flush({
				data: {
					favorites: favoriteIds.map((gameId, index) => ({
						id: `fav-${gameId}`,
						position: index + 1,
						game: { ...hades, id: gameId }
					}))
				}
			});
		}
		if (url === `${api}/users/me/wishlist/game-ids`)
			return req.flush({ data: { gameIds: wishlistIds } });
		if (method === "POST" && url === `${api}/users/me/wishlist`) {
			wishlistAdds.push(body);
			wishlistIds = [...wishlistIds, body.gameId];
			return req.flush({
				data: { wishlist: { id: "w1", game: hades, platform } }
			});
		}
		if (method === "GET" && url === `${api}/users/me/backlog`)
			return req.flush({ data: { backlog: runs, total: runs.length } });
		if (method === "POST" && url === `${api}/users/me/backlog`) {
			createdRuns.push(body);
			const run: BacklogEntry = {
				id: "b1",
				status: body.status,
				isPublic: true,
				score: body.score,
				duration: body.duration,
				game: {
					id: hades.id,
					code: hades.code,
					title: hades.title,
					isDlc: false
				},
				platform: {
					id: platform.id,
					abbreviation: platform.abbreviation
				}
			};
			runs = [run];
			return req.flush({ data: { backlog: run } });
		}
		if (url === `${api}/users/me/game-shelf`)
			return req.flush({ data: { gameShelf: [], total: 0 } });
		if (url === `${api}/users/me/queue`)
			return req.flush({ data: { queue: [], total: 0 } });
		if (url.endsWith("/mood-tags"))
			return req.flush({ data: { tags: [] } });
		if (url.endsWith("/tags")) return req.flush({ data: { tags: [] } });
		throw new Error(`Unexpected request: ${method} ${url}`);
	}

	function answerPending() {
		for (let round = 0; round < 10; round++) {
			const pending = httpTesting
				.match(() => true)
				.filter(req => !req.cancelled);
			if (pending.length === 0) return;
			pending.forEach(answer);
		}
	}

	async function untilVisible(assertion: () => void) {
		await waitFor(() => {
			answerPending();
			assertion();
		});
	}

	async function libraryItem(name: RegExp | string) {
		await waitFor(() =>
			expect(
				screen.queryByRole("menu", { name: "Your library" })
			).not.toBeInTheDocument()
		);
		await userEvent.click(
			screen.getByRole("button", { name: "More library actions" })
		);
		const menu = await screen.findByRole("menu", { name: "Your library" });
		return within(menu).getByRole("menuitem", { name });
	}

	async function expectLibraryItem(name: RegExp | string) {
		expect(await libraryItem(name)).toBeInTheDocument();
		await userEvent.keyboard("{Escape}");
	}

	function heroActions() {
		const actions = screen.getByRole("button", {
			name: "More library actions"
		});
		return within(
			actions.closest("app-game-library-actions") as HTMLElement
		);
	}

	async function renderGame() {
		const { fixture } = await render(GameDetailHost, {
			providers: [provideHttpClient(), provideHttpClientTesting()],
			routes: [{ path: "games/:code", component: GameDetail }],
			initialRoute: "/games/hades"
		});
		TestBed.inject(ApplicationRef).components.push(fixture.componentRef);
		httpTesting = TestBed.inject(HttpTestingController);
		TestBed.inject(AuthService).loadUser().subscribe();
		await untilVisible(() =>
			expect(
				screen.getByRole("heading", { level: 1, name: "Hades" })
			).toBeInTheDocument()
		);
	}

	beforeEach(() => {
		localStorage.clear();
		runs = [];
		favoriteIds = [];
		wishlistIds = [];
		myLists = [
			{ id: "l1", name: "Roguelikes", isPublic: true, contains: false },
			{ id: "l2", name: "Couch co-op", isPublic: false, contains: false }
		];
		sagaTracked = false;
		sagaExists = true;
		sagaName = metroidSaga.name;
		sagaTrackCalls = [];
		sagaTrackFailures = [];
		externalLinks = [];
		createdRuns.length = 0;
		listUpdates.length = 0;
		wishlistAdds.length = 0;
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
		vi.stubGlobal(
			"IntersectionObserver",
			class {
				observe = vi.fn();
				unobserve = vi.fn();
				disconnect = vi.fn();
			}
		);
	});

	afterEach(() => {
		answerPending();
		httpTesting.verify();
		vi.unstubAllGlobals();
	});

	it("links to IGDB with its short url and skips unusable external ids", async () => {
		externalLinks = [
			{ source: "rawg", externalId: "1234" },
			{ source: "igdb", externalId: "1942" },
			{ source: "unknown-source", externalId: "1" }
		];
		await renderGame();

		expect(screen.getByRole("link", { name: /IGDB/ })).toHaveAttribute(
			"href",
			"https://www.igdb.com/g/1hy"
		);
		expect(screen.getByRole("link", { name: /RAWG/ })).toHaveAttribute(
			"href",
			"https://rawg.io/games/1234"
		);
	});

	it("hides the IGDB link when the stored id is not numeric", async () => {
		externalLinks = [{ source: "igdb", externalId: "the-witcher-3" }];
		await renderGame();

		expect(
			screen.queryByRole("link", { name: /IGDB/ })
		).not.toBeInTheDocument();
	});

	it("links to HowLongToBeat and OpenCritic when the game has their ids", async () => {
		externalLinks = [
			{ source: "hltb", externalId: "62941" },
			{ source: "opencritic", externalId: "463" }
		];
		await renderGame();

		expect(
			screen.getByRole("link", { name: /HowLongToBeat/ })
		).toHaveAttribute("href", "https://howlongtobeat.com/game/62941");
		expect(
			screen.getByRole("link", { name: /OpenCritic/ })
		).toHaveAttribute("href", "https://opencritic.com/game/463/game");
	});

	it("hides the HowLongToBeat and OpenCritic links when their ids are unusable", async () => {
		externalLinks = [
			{ source: "hltb", externalId: "" },
			{ source: "opencritic", externalId: "463/hades" }
		];
		await renderGame();

		expect(
			screen.queryByRole("link", { name: /HowLongToBeat/ })
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: /OpenCritic/ })
		).not.toBeInTheDocument();
	});

	it("adds the game to My Games and shows the new run status", async () => {
		const user = userEvent.setup();
		await renderGame();

		await user.click(
			heroActions().getByRole("button", { name: /Add to My Games/ })
		);
		const dialog = await screen.findByRole("dialog", {
			name: "Add to My Games"
		});
		await untilVisible(() =>
			expect(
				within(dialog).getByRole("button", { name: "Add" })
			).toBeEnabled()
		);

		await user.click(within(dialog).getByRole("button", { name: "Add" }));

		await untilVisible(() =>
			expect(
				heroActions().getByRole("button", { name: /Not Started/ })
			).toBeInTheDocument()
		);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(
			heroActions().queryByRole("button", { name: /Add to My Games/ })
		).not.toBeInTheDocument();
		expect(createdRuns).toEqual([
			expect.objectContaining({
				gameId: "g1",
				platformId: "p1",
				score: 4.65,
				duration: 22,
				status: "not_started"
			})
		]);
	});

	it("adds the game to a list from the lists dialog", async () => {
		const user = userEvent.setup();
		await renderGame();

		await user.click(await libraryItem("Add to a list"));
		const dialog = await screen.findByRole("dialog", {
			name: "Add to your lists"
		});
		const roguelikes = within(dialog).getByRole("checkbox", {
			name: /Roguelikes/
		});
		expect(roguelikes).not.toBeChecked();
		expect(within(dialog).getByLabelText("Private")).toBeInTheDocument();

		await user.click(roguelikes);
		expect(roguelikes).toBeChecked();
		await user.click(within(dialog).getByRole("button", { name: "Save" }));

		await untilVisible(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		);
		expect(listUpdates).toEqual([["l1"]]);
		await expectLibraryItem("In 1 list");
	});

	it("marks the game as favorite and unmarks it again", async () => {
		const user = userEvent.setup();
		await renderGame();

		const addFavorite = heroActions().getByRole("button", {
			name: "Add to favorites"
		});
		expect(addFavorite).toHaveAttribute("aria-pressed", "false");

		await user.click(addFavorite);
		await untilVisible(() =>
			expect(
				heroActions().getByRole("button", {
					name: "Remove from favorites"
				})
			).toHaveAttribute("aria-pressed", "true")
		);
		expect(favoriteIds).toEqual(["g1"]);

		await user.click(
			heroActions().getByRole("button", { name: "Remove from favorites" })
		);
		await untilVisible(() =>
			expect(
				heroActions().getByRole("button", { name: "Add to favorites" })
			).toHaveAttribute("aria-pressed", "false")
		);
		expect(favoriteIds).toEqual([]);
	});

	it("adds the game to Want to Get with a platform", async () => {
		const user = userEvent.setup();
		await renderGame();

		await user.click(await libraryItem("Add to Want to Get"));
		const dialog = await screen.findByRole("dialog", {
			name: "Add to Want to Get"
		});
		const add = within(dialog).getByRole("button", { name: "Add" });
		expect(add).toBeDisabled();

		const pc = within(dialog).getByRole("radio", { name: "PC" });
		await user.click(pc);
		expect(pc).toBeChecked();
		expect(add).toBeEnabled();
		await user.click(add);

		await untilVisible(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		);
		expect(wishlistAdds).toEqual([{ gameId: "g1", platformId: "p1" }]);
		await expectLibraryItem("Remove from Want to Get");
	});

	describe("saga tracking from the hero", () => {
		function sagaTrackButton() {
			return screen.getByRole("button", { name: /^(Track|Tracking)$/ });
		}

		it("sends a single request when the user clicks Track several times", async () => {
			const user = userEvent.setup();
			await renderGame();

			await user.tripleClick(sagaTrackButton());

			await untilVisible(() =>
				expect(sagaTrackButton()).toHaveAttribute(
					"aria-pressed",
					"true"
				)
			);
			expect(sagaTrackCalls).toEqual(["POST"]);
		});

		it("explains the failure and keeps the saga untracked when tracking fails", async () => {
			const user = userEvent.setup();
			await renderGame();
			sagaTrackFailures.push(500);

			await user.click(sagaTrackButton());

			await untilVisible(() =>
				expect(
					screen.getByText("Couldn't update Metroid. Try again.")
				).toBeInTheDocument()
			);
			expect(sagaTrackButton()).toHaveAttribute("aria-pressed", "false");
			expect(sagaTrackButton()).toBeEnabled();
		});

		it("keeps the saga tracked when stopping fails offline", async () => {
			const user = userEvent.setup();
			sagaTracked = true;
			sagaName = "Super Metroid";
			await renderGame();
			sagaTrackFailures.push(NETWORK_ERROR);

			await user.click(sagaTrackButton());

			await untilVisible(() =>
				expect(
					screen.getByText(
						"Couldn't update Super Metroid. Try again."
					)
				).toBeInTheDocument()
			);
			expect(sagaTrackButton()).toHaveAttribute("aria-pressed", "true");
			expect(sagaTrackCalls).toEqual(["DELETE"]);
		});

		it("reloads the game without the saga link when the saga was removed", async () => {
			const user = userEvent.setup();
			await renderGame();
			sagaExists = false;
			sagaTrackFailures.push(404);

			await user.click(sagaTrackButton());

			await untilVisible(() => {
				expect(
					screen.getByText("Metroid is no longer in the catalog.")
				).toBeInTheDocument();
				expect(
					screen.getByRole("heading", { level: 1, name: "Hades" })
				).toBeInTheDocument();
				expect(
					screen.queryByRole("link", { name: /Metroid/ })
				).not.toBeInTheDocument();
			});
		});
	});
});
