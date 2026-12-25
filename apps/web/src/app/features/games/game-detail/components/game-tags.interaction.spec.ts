import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../../environments/environment";
import {
	type CommunityTag,
	type UserTag
} from "../../../../core/services/mood-tags.model";
import { ToastService } from "../../../../core/services/toast";
import { ViewportService } from "../../../../core/services/viewport";
import { tagCode } from "../../../../shared/utils/tag-code";
import { GameTags } from "./game-tags";

const api = environment.apiUrl;

const POPULAR = [
	{ tag: "co-op", code: "co-op", games: 12, players: 30 },
	{ tag: "relaxing", code: "relaxing", games: 8, players: 20 },
	{ tag: "chill", code: "chill", games: 3, players: 6 }
];

function communityTag(
	tag: string,
	players: number,
	mine = false
): CommunityTag {
	return {
		tag,
		code: tagCode(tag),
		players,
		mine,
		myTags: mine ? [tag] : [],
		myVersion: mine ? tag : null
	};
}

function ownTag(tag: string, usageCount: number): UserTag {
	return {
		tag,
		code: tagCode(tag),
		usageCount,
		description: null,
		favoriteOrder: null,
		icon: "bolt",
		color: "rose"
	};
}

describe("GameTags interaction", () => {
	let httpTesting: HttpTestingController;
	let fixture: ComponentFixture<GameTags>;
	let communityByGame: Record<string, CommunityTag[]>;
	let mineByGame: Record<string, string[]>;
	let putBodies: { gameId: string; tags: string[] }[];
	let heldPuts: TestRequest[];
	let holdPuts: boolean;
	let failNextPut: number | null;
	let searches: string[];
	let myTags: UserTag[];
	let failMyTags: boolean;
	let failCommunity: boolean;
	let heldLoads: Map<string, TestRequest>;
	let holdLoadsOf: Set<string>;
	const isMobile = signal(false);
	let toast: {
		error: ReturnType<typeof vi.fn<(message: string) => void>>;
		success: ReturnType<typeof vi.fn<(message: string) => void>>;
	};

	function answerPut(req: TestRequest) {
		const gameId = req.request.url.split("/").at(-2) ?? "";
		const tags = req.request.body.tags as string[];
		if (failNextPut !== null) {
			const status = failNextPut;
			failNextPut = null;
			return req.flush(
				{ title: "Nope" },
				{ status, statusText: "Error" }
			);
		}
		mineByGame[gameId] = tags;
		req.flush({ data: { tags } });
	}

	function answer(req: TestRequest) {
		const { method, url } = req.request;
		const communityMatch = url.match(/\/games\/([^/]+)\/tags$/);
		if (method === "GET" && communityMatch) {
			const gameId = communityMatch[1];
			if (holdLoadsOf.has(gameId)) {
				heldLoads.set(gameId, req);
				return;
			}
			return req.flush({
				data: { tags: communityByGame[gameId] ?? [] }
			});
		}
		const putMatch = url.match(/\/users\/me\/games\/([^/]+)\/mood-tags$/);
		if (method === "PUT" && putMatch) {
			putBodies.push({
				gameId: putMatch[1],
				tags: [...req.request.body.tags]
			});
			if (holdPuts) {
				heldPuts.push(req);
				return;
			}
			return answerPut(req);
		}
		if (method === "GET" && url === `${api}/users/me/mood-tags`) {
			if (failMyTags)
				return req.flush(null, { status: 500, statusText: "Error" });
			return req.flush({ data: { tags: myTags } });
		}
		if (failCommunity && url.startsWith(`${api}/tags/`))
			return req.flush(null, { status: 500, statusText: "Error" });
		if (url === `${api}/tags/popular`)
			return req.flush({ data: { tags: POPULAR } });
		if (url === `${api}/tags/search`) {
			const search = req.request.params.get("search") ?? "";
			searches.push(search);
			return req.flush({
				data: {
					tags: POPULAR.filter(item => item.tag.includes(search))
				}
			});
		}
		throw new Error(`Unexpected request: ${method} ${url}`);
	}

	function answerPending() {
		for (let round = 0; round < 10; round++) {
			const pending = httpTesting
				.match(() => true)
				.filter(req => !req.cancelled && !heldPuts.includes(req));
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

	async function respond() {
		answerPending();
		await fixture.whenStable();
	}

	async function releasePut() {
		const req = heldPuts.shift();
		if (!req) throw new Error("No held PUT");
		answerPut(req);
		await respond();
	}

	async function renderTags(
		inputs: { gameId?: string; readonly?: boolean } = {}
	) {
		const view = await render(GameTags, {
			inputs: { gameId: "g1", readonly: false, ...inputs },
			providers: [
				provideRouter([]),
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: ToastService, useValue: toast },
				{ provide: ViewportService, useValue: { isMobile } }
			]
		});
		httpTesting = TestBed.inject(HttpTestingController);
		fixture = view.fixture;
		await untilVisible(() =>
			expect(
				screen.queryByRole("list", { name: "Loading tags" })
			).not.toBeInTheDocument()
		);
		return view;
	}

	const chip = (name: string | RegExp) =>
		within(
			screen.getByRole("list", { name: "Tags on this game" })
		).getByRole("button", { name });
	const options = (group: string) =>
		within(screen.getByRole("group", { name: group }))
			.getAllByRole("option")
			.map(option =>
				Array.from(option.children)
					.map(part => part.textContent?.trim())
					.join(" ")
			);
	const field = () =>
		screen.getByRole("combobox", { name: "Add a tag" }) as HTMLInputElement;

	beforeEach(() => {
		communityByGame = {
			g1: [
				communityTag("relaxing", 4),
				communityTag("short", 3),
				communityTag("cozy", 2, true),
				communityTag("podcast game", 1, true)
			],
			g2: [communityTag("brutal", 6)]
		};
		mineByGame = { g1: ["cozy", "podcast game"], g2: [] };
		putBodies = [];
		heldPuts = [];
		holdPuts = false;
		failNextPut = null;
		searches = [];
		myTags = [];
		failMyTags = false;
		failCommunity = false;
		heldLoads = new Map();
		holdLoadsOf = new Set();
		isMobile.set(false);
		toast = { error: vi.fn(), success: vi.fn() };
	});

	afterEach(() => {
		heldPuts.forEach(req => req.flush({ data: { tags: [] } }));
		heldPuts = [];
		answerPending();
		httpTesting.verify();
	});

	it("shows each tag with its players, marks mine as pressed and links every tag to its page", async () => {
		await renderTags();

		expect(chip("relaxing, 4 players")).toHaveAttribute(
			"aria-pressed",
			"false"
		);
		expect(chip("cozy, 2 players")).toHaveAttribute("aria-pressed", "true");
		expect(chip("podcast game, 1 player")).toHaveAttribute(
			"aria-pressed",
			"true"
		);
		expect(
			screen.getByRole("link", { name: "Games tagged podcast game" })
		).toHaveAttribute("href", "/tags/podcast-game");
		expect(screen.getByText("2/10")).toBeInTheDocument();
	});

	it("adds my vote at once and a double click sends a single request", async () => {
		const user = userEvent.setup();
		holdPuts = true;
		await renderTags();

		await user.dblClick(chip("relaxing, 4 players"));
		await respond();

		expect(chip("relaxing, 5 players")).toHaveAttribute(
			"aria-pressed",
			"true"
		);
		expect(putBodies).toEqual([
			{ gameId: "g1", tags: ["cozy", "podcast game", "relaxing"] }
		]);
		expect(screen.getByRole("status")).toHaveTextContent(
			"Added your vote for relaxing."
		);
		await releasePut();
		expect(chip("relaxing, 5 players")).toHaveAttribute(
			"aria-pressed",
			"true"
		);
		expect(putBodies).toHaveLength(1);
	});

	it("keeps a tag I just stopped using on screen so I can take the tap back", async () => {
		const user = userEvent.setup();
		await renderTags();

		await user.click(chip("podcast game, 1 player"));
		await respond();

		expect(chip("podcast game, 0 players")).toHaveAttribute(
			"aria-pressed",
			"false"
		);
		expect(putBodies.at(-1)?.tags).toEqual(["cozy"]);

		await user.click(chip("podcast game, 0 players"));
		await respond();

		expect(chip("podcast game, 1 player")).toHaveAttribute(
			"aria-pressed",
			"true"
		);
		expect(putBodies.at(-1)?.tags).toEqual(["cozy", "podcast game"]);
	});

	it("turns rapid taps on different tags into one request at a time that ends in my last choice", async () => {
		const user = userEvent.setup();
		holdPuts = true;
		await renderTags();

		await user.click(chip("relaxing, 4 players"));
		await user.click(chip("short, 3 players"));
		await user.click(chip("cozy, 2 players"));
		await respond();

		expect(putBodies).toHaveLength(1);
		await releasePut();
		expect(putBodies).toHaveLength(2);
		expect(new Set(putBodies[1].tags)).toEqual(
			new Set(["podcast game", "relaxing", "short"])
		);
		await releasePut();
		expect(putBodies).toHaveLength(2);
		expect(new Set(mineByGame["g1"])).toEqual(
			new Set(["podcast game", "relaxing", "short"])
		);
		expect(chip("cozy, 1 player")).toHaveAttribute("aria-pressed", "false");
	});

	it("puts my tags back and warns when the server fails", async () => {
		const user = userEvent.setup();
		failNextPut = 500;
		await renderTags();

		await user.click(chip("relaxing, 4 players"));
		await respond();

		expect(chip("relaxing, 4 players")).toHaveAttribute(
			"aria-pressed",
			"false"
		);
		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't update your tags. Try again."
		);
		expect(screen.getByRole("status")).toHaveTextContent(
			"Your tags weren't saved."
		);
	});

	it("puts my tags back without a second warning when the free plan limit answers", async () => {
		const user = userEvent.setup();
		failNextPut = 402;
		await renderTags();

		await user.click(chip("short, 3 players"));
		await respond();

		expect(chip("short, 3 players")).toHaveAttribute(
			"aria-pressed",
			"false"
		);
		expect(toast.error).not.toHaveBeenCalled();
	});

	it("suggests popular tags in an empty field and adds the one I click", async () => {
		const user = userEvent.setup();
		await renderTags();

		await user.click(field());
		await untilVisible(() =>
			expect(
				screen.getByRole("group", { name: "Popular tags" })
			).toBeInTheDocument()
		);
		const listbox = screen.getByRole("group", { name: "Popular tags" });
		expect(options("Popular tags")).toEqual([
			"group co-op 12 games",
			"group relaxing 8 games",
			"group chill 3 games"
		]);

		await user.click(
			within(listbox).getByRole("option", { name: /co-op/ })
		);
		await respond();

		expect(chip("co-op, 1 player")).toHaveAttribute("aria-pressed", "true");
		expect(putBodies.at(-1)?.tags).toEqual([
			"cozy",
			"podcast game",
			"co-op"
		]);
		expect(field()).toHaveValue("");
	});

	it("searches once after the typing stops and adds a normalized new tag with Enter", async () => {
		await renderTags();
		fireEvent.focus(field());

		for (const value of ["  C", "  Ch", "  Chi", "  Chill  Vibes "]) {
			fireEvent.input(field(), { target: { value } });
		}
		expect(
			screen.getByRole("option", { name: "Add “chill vibes”" })
		).toBeInTheDocument();
		await untilVisible(() => expect(searches).toEqual(["chill vibes"]));
		expect(field()).toHaveAttribute("aria-expanded", "true");

		fireEvent.keyDown(field(), { key: "Enter" });
		fireEvent.keyDown(field(), { key: "Enter" });
		await respond();

		expect(chip("chill vibes, 1 player")).toHaveAttribute(
			"aria-pressed",
			"true"
		);
		expect(putBodies).toEqual([
			{ gameId: "g1", tags: ["cozy", "podcast game", "chill vibes"] }
		]);
	});

	it("offers search matches next to the new tag and skips tags I already use", async () => {
		const user = userEvent.setup();
		await renderTags();
		fireEvent.focus(field());

		fireEvent.input(field(), { target: { value: "co" } });
		await untilVisible(() =>
			expect(
				screen.getByRole("option", { name: /co-op/ })
			).toBeInTheDocument()
		);
		expect(
			screen.getByRole("option", { name: "Add “co”" })
		).toBeInTheDocument();

		fireEvent.input(field(), { target: { value: "Cozy" } });
		await untilVisible(() =>
			expect(
				screen.getByText("“cozy” is already one of your tags here.")
			).toBeInTheDocument()
		);
		expect(
			screen.queryByRole("option", { name: "Add “cozy”" })
		).not.toBeInTheDocument();
		await user.keyboard("{Escape}");
		await respond();
		expect(putBodies).toEqual([]);
	});

	it("still adds what I typed with Enter after closing the list with Escape", async () => {
		await renderTags();
		fireEvent.focus(field());
		fireEvent.input(field(), { target: { value: "Comfy" } });

		fireEvent.keyDown(field(), { key: "Escape" });
		expect(field()).toHaveAttribute("aria-expanded", "false");
		fireEvent.keyDown(field(), { key: "Enter" });
		await respond();

		expect(chip("comfy, 1 player")).toHaveAttribute("aria-pressed", "true");
		expect(putBodies.at(-1)?.tags).toEqual([
			"cozy",
			"podcast game",
			"comfy"
		]);
	});

	it("suggests my most used tags first, with their look, and then the popular ones I don't have", async () => {
		const user = userEvent.setup();
		myTags = [ownTag("co-op 🎮", 9), ownTag("cozy", 4), ownTag("solo", 0)];
		await renderTags();

		await user.click(field());
		await untilVisible(() =>
			expect(options("Popular tags")).toHaveLength(2)
		);

		expect(options("Your tags")).toEqual([
			"bolt co-op 🎮 9 games",
			"bolt solo 0 games"
		]);
		expect(options("Popular tags")).toEqual([
			"group relaxing 8 games",
			"group chill 3 games"
		]);
		const icon = screen
			.getByRole("option", { name: /co-op/ })
			.querySelector("app-tag-icon") as HTMLElement;
		expect(icon.style.color).toBe("var(--color-view-rose)");

		await user.keyboard("{ArrowDown}{ArrowUp}{Enter}");
		await respond();
		expect(putBodies.at(-1)?.tags).toEqual([
			"cozy",
			"podcast game",
			"co-op 🎮"
		]);
	});

	it("offers my version instead of a new variant whatever the accents, case or symbols I type", async () => {
		myTags = [ownTag("relajación 🌙", 1)];
		await renderTags();
		fireEvent.focus(field());

		for (const value of ["RELAJACIÓN", "relajacion!!", "Relajación 🌙"]) {
			fireEvent.input(field(), { target: { value } });
			await untilVisible(() =>
				expect(options("Your tags")).toEqual([
					"bolt relajación 🌙 1 game"
				])
			);
			expect(
				screen.queryByRole("option", { name: /^Add/ })
			).not.toBeInTheDocument();
		}
	});

	it("keeps suggesting my tags when the community search fails, and the other way around", async () => {
		myTags = [ownTag("comfy", 3)];
		failCommunity = true;
		await renderTags();
		fireEvent.focus(field());
		fireEvent.input(field(), { target: { value: "com" } });

		await untilVisible(() =>
			expect(options("Your tags")).toEqual(["bolt comfy 3 games"])
		);

		fireEvent.blur(field());
		failCommunity = false;
		failMyTags = true;
		fireEvent.focus(field());
		fireEvent.input(field(), { target: { value: "chil" } });
		await untilVisible(() =>
			expect(options("Community tags")).toEqual(["group chill 3 games"])
		);
	});

	it("does not offer to add punctuation and explains why", async () => {
		await renderTags();
		fireEvent.focus(field());

		fireEvent.input(field(), { target: { value: "..." } });
		fireEvent.keyDown(field(), { key: "Enter" });
		await respond();

		expect(field()).toHaveAttribute("aria-invalid", "true");
		expect(
			screen.getByText("Use at least one letter, number or emoji.")
		).toBeInTheDocument();
		expect(putBodies).toEqual([]);
	});

	it("votes with the version I already use and removes every version of mine at once", async () => {
		const user = userEvent.setup();
		communityByGame["g1"] = [
			{ ...communityTag("cine", 4), myVersion: "cine 🚬🗿" },
			{
				...communityTag("pixel art", 2, true),
				myTags: ["pixel art", "pixel-art"]
			}
		];
		await renderTags();
		expect(screen.getByText("2/10")).toBeInTheDocument();

		await user.click(chip("cine, 4 players"));
		await respond();

		expect(putBodies.at(-1)?.tags).toEqual([
			"pixel art",
			"pixel-art",
			"cine 🚬🗿"
		]);
		expect(chip("cine 🚬🗿, 5 players")).toHaveAttribute(
			"aria-pressed",
			"true"
		);
		expect(
			screen.getByRole("link", { name: "Games tagged cine 🚬🗿" })
		).toHaveAttribute("href", "/tags/cine");

		await user.dblClick(chip("pixel art, 2 players"));
		await respond();
		expect(chip("pixel art, 1 player")).toBeInTheDocument();
	});

	it("does nothing on Enter with an empty field and the list closed", async () => {
		await renderTags();
		fireEvent.focus(field());
		fireEvent.keyDown(field(), { key: "Escape" });

		fireEvent.keyDown(field(), { key: "Enter" });
		await respond();

		expect(putBodies).toEqual([]);
	});

	it("rejects a tag longer than 15 characters without offering to add it", async () => {
		await renderTags();
		fireEvent.focus(field());

		fireEvent.input(field(), { target: { value: "x".repeat(16) } });

		expect(field()).toHaveAttribute("aria-invalid", "true");
		expect(
			screen.getByText("Use 15 characters or fewer.")
		).toBeInTheDocument();
		fireEvent.keyDown(field(), { key: "Enter" });
		await respond();
		expect(putBodies).toEqual([]);
	});

	it("stops adding at 10 tags on a game but still lets me remove one", async () => {
		const user = userEvent.setup();
		const mine = Array.from({ length: 10 }, (_, i) =>
			communityTag(`mine ${i}`, 1, true)
		);
		communityByGame["g1"] = [communityTag("relaxing", 4), ...mine];
		await renderTags();
		await user.click(
			screen.getByRole("button", { name: /^Show all 11 tags/ })
		);

		expect(chip("relaxing, 4 players")).toBeDisabled();
		expect(field()).toBeDisabled();
		expect(screen.getByText("10/10")).toBeInTheDocument();
		expect(
			screen.getByText(/Remove one to add another/)
		).toBeInTheDocument();

		await user.click(chip("mine 3, 1 player"));
		await respond();

		expect(chip("relaxing, 4 players")).toBeEnabled();
		expect(field()).toBeEnabled();
		expect(putBodies.at(-1)?.tags).toHaveLength(9);
	});

	it("shows visitors the tags as links only, without voting or a field", async () => {
		communityByGame["g1"] = [communityTag("relaxing", 4)];
		await renderTags({ readonly: true });

		expect(
			screen.getByRole("link", {
				name: "Games tagged relaxing, 4 players"
			})
		).toHaveAttribute("href", "/tags/relaxing");
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
		expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
	});

	it("ignores a late save from the previous game after switching games", async () => {
		const user = userEvent.setup();
		holdPuts = true;
		const view = await renderTags();

		await user.click(chip("relaxing, 4 players"));
		answerPending();
		view.fixture.componentRef.setInput("gameId", "g2");
		await untilVisible(() =>
			expect(chip("brutal, 6 players")).toBeInTheDocument()
		);
		await releasePut();

		expect(screen.queryByRole("button", { name: /relaxing/ })).toBeNull();
		expect(chip("brutal, 6 players")).toHaveAttribute(
			"aria-pressed",
			"false"
		);
		expect(screen.getByText("0/10")).toBeInTheDocument();
		expect(putBodies).toHaveLength(1);
	});

	it("offers a retry when the tags fail to load", async () => {
		const user = userEvent.setup();
		await render(GameTags, {
			inputs: { gameId: "g1" },
			providers: [
				provideRouter([]),
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: ToastService, useValue: toast },
				{ provide: ViewportService, useValue: { isMobile } }
			]
		});
		httpTesting = TestBed.inject(HttpTestingController);
		httpTesting
			.expectOne(`${api}/games/g1/tags`)
			.flush(null, { status: 500, statusText: "Error" });

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent(
			"Couldn't load the tags for this game."
		);

		await user.click(
			within(alert).getByRole("button", { name: "Try again" })
		);
		await untilVisible(() =>
			expect(chip("relaxing, 4 players")).toBeInTheDocument()
		);
	});

	describe("folding", () => {
		const manyTags = (count: number) =>
			Array.from({ length: count }, (_, i) =>
				communityTag(`tag ${i}`, count + 1 - i)
			);
		const shownTags = () =>
			within(screen.getByRole("list", { name: "Tags on this game" }))
				.getAllByRole("button")
				.map(button =>
					button.getAttribute("aria-label")?.split(",").at(0)
				);
		const showAll = () => screen.getByRole("button", { name: /^Show all/ });
		const showFewer = () =>
			screen.getByRole("button", { name: /^Show fewer/ });

		it("puts mine first when loading and does not move tags as I vote", async () => {
			const user = userEvent.setup();
			await renderTags();
			const order = ["cozy", "podcast game", "relaxing", "short"];
			expect(shownTags()).toEqual(order);

			await user.click(chip("short, 3 players"));
			await user.click(chip("cozy, 2 players"));
			await respond();

			expect(shownTags()).toEqual(order);
		});

		it("offers no toggle when every tag fits", async () => {
			communityByGame["g1"] = manyTags(10);
			await renderTags();

			expect(shownTags()).toHaveLength(10);
			expect(
				screen.queryByRole("button", { name: /^Show/ })
			).not.toBeInTheDocument();
		});

		it("unfolds and folds again keeping the focus on the same toggle", async () => {
			const user = userEvent.setup();
			communityByGame["g1"] = manyTags(14);
			await renderTags();
			const toggle = showAll();

			expect(toggle).toHaveTextContent("Show all 14 tags");
			expect(toggle).toHaveAttribute("aria-expanded", "false");
			expect(toggle).toHaveAttribute(
				"aria-controls",
				screen.getByRole("list", { name: "Tags on this game" }).id
			);
			expect(shownTags()).toHaveLength(10);

			toggle.focus();
			await user.keyboard("{Enter}");
			expect(shownTags()).toHaveLength(14);
			expect(showFewer()).toBe(toggle);
			expect(toggle).toHaveAttribute("aria-expanded", "true");
			expect(toggle).toHaveFocus();

			await user.keyboard("{Enter}");
			expect(shownTags()).toHaveLength(10);
			expect(toggle).toHaveFocus();
		});

		it("lands where it started after a double click on the toggle", async () => {
			const user = userEvent.setup();
			communityByGame["g1"] = manyTags(14);
			await renderTags();

			await user.dblClick(showAll());

			expect(shownTags()).toHaveLength(10);
		});

		it("shows fewer tags on mobile and more to visitors on desktop", async () => {
			communityByGame["g1"] = manyTags(14);
			const view = await renderTags({ readonly: true });
			const links = () =>
				within(
					screen.getByRole("list", { name: "Tags on this game" })
				).getAllByRole("link");
			expect(links()).toHaveLength(12);

			isMobile.set(true);
			view.fixture.detectChanges();
			expect(links()).toHaveLength(6);
		});

		it("keeps a tag I just added on screen while folded", async () => {
			communityByGame["g1"] = manyTags(14);
			await renderTags();
			fireEvent.focus(field());
			fireEvent.input(field(), { target: { value: "Comfy" } });
			fireEvent.keyDown(field(), { key: "Enter" });
			await respond();

			expect(showAll()).toHaveAttribute("aria-expanded", "false");
			expect(shownTags()).toHaveLength(11);
			expect(shownTags().at(-1)).toBe("comfy");
		});

		it("keeps a hidden tag I voted for on screen after folding with the vote in flight", async () => {
			const user = userEvent.setup();
			holdPuts = true;
			communityByGame["g1"] = manyTags(14);
			await renderTags();

			await user.click(showAll());
			await user.click(chip("tag 12, 3 players"));
			await user.click(showFewer());
			await respond();
			expect(shownTags()).toContain("tag 12");
			expect(shownTags()).not.toContain("tag 13");

			failNextPut = 500;
			await releasePut();
			expect(chip("tag 12, 3 players")).toHaveAttribute(
				"aria-pressed",
				"false"
			);
			expect(toast.error).toHaveBeenCalledTimes(1);
		});

		it("keeps my own tag past the fold on screen and focused after I take the vote back", async () => {
			const user = userEvent.setup();
			isMobile.set(true);
			communityByGame["g1"] = Array.from({ length: 9 }, (_, i) =>
				communityTag(`mine ${i}`, 3, true)
			);
			await renderTags();

			await user.click(chip("mine 8, 3 players"));
			await respond();

			expect(chip("mine 8, 2 players")).toHaveFocus();
		});

		it("starts folded in the next game and ignores the late tags of the previous one", async () => {
			const user = userEvent.setup();
			communityByGame["g1"] = manyTags(14);
			communityByGame["g3"] = [communityTag("brutal", 6)];
			holdLoadsOf.add("g2");
			const view = await renderTags();
			await user.click(showAll());

			view.fixture.componentRef.setInput("gameId", "g2");
			view.fixture.detectChanges();
			answerPending();
			expect(
				screen.getByRole("list", { name: "Loading tags" })
			).toBeInTheDocument();
			expect(
				screen.queryByRole("button", { name: /^Show/ })
			).not.toBeInTheDocument();
			expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

			view.fixture.componentRef.setInput("gameId", "g3");
			await untilVisible(() =>
				expect(chip("brutal, 6 players")).toBeInTheDocument()
			);
			expect(heldLoads.get("g2")?.cancelled).toBe(true);

			communityByGame["g1"] = manyTags(12);
			view.fixture.componentRef.setInput("gameId", "g1");
			await untilVisible(() => expect(showAll()).toBeInTheDocument());
			expect(showAll()).toHaveAttribute("aria-expanded", "false");
		});
	});
});
