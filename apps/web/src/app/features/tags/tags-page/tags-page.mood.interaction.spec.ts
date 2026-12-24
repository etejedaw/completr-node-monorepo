import "@testing-library/jest-dom/vitest";

import { screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { gamesTitled, TagsPageHarness, userTag } from "./tags-page.testing";

const MY_TAGS = "GET /users/me/mood-tags";
const COZY_GAMES = "GET /users/me/mood-tags/cozy/games";
const SHORT_GAMES = "GET /users/me/mood-tags/short/games";

describe("Tags page mood picker", () => {
	let page: TagsPageHarness;
	let user: ReturnType<typeof userEvent.setup>;

	beforeEach(() => {
		user = userEvent.setup();
		page = new TagsPageHarness();
		page.setUp();
		page.tags = [userTag("short"), userTag("cozy"), userTag("empty")];
		page.games = {
			cozy: gamesTitled("Gris", "Spiritfarer", "Unpacking"),
			short: gamesTitled("Inside", "Limbo")
		};
	});

	afterEach(() => page.tearDown());

	it("opens the most used tag without favorites and writes it over the entry", async () => {
		await page.open();

		expect(page.chosenPills()).toEqual(["cozy, 3 games"]);
		expect(page.selectedInUrl).toBe("cozy");
		expect(page.gameTitles()).toEqual(["Gris", "Spiritfarer", "Unpacking"]);
		await page.goBack();
		expect(page.url).toBe("/start");
	});

	it("opens the first favorite before the most used one", async () => {
		page.tags = page.tags.map(tag =>
			tag.tag === "empty" ? { ...tag, favoriteOrder: 0 } : tag
		);
		await page.open();

		expect(page.selectedInUrl).toBe("empty");
	});

	it.each(["/tags?tag=nope", "/tags?tag=", "/tags?tag=COZY%2F%3F"])(
		"replaces the unknown tag of %s",
		async url => {
			await page.open(url);

			expect(page.selectedInUrl).toBe("cozy");
			expect(page.toast.error).not.toHaveBeenCalled();
			await page.goBack();
			expect(page.url).toBe("/start");
		}
	);

	it.each(["cine", "cine 🚬🗿"])(
		"opens a tag from ?tag=%s and leaves its code in the URL",
		async link => {
			page.tags = [userTag("cozy"), userTag("cine 🚬🗿")];
			page.games = { "cine 🚬🗿": gamesTitled("Disco Elysium") };
			await page.open(`/tags?tag=${encodeURIComponent(link)}`);

			expect(page.chosenPills()).toEqual(["cine 🚬🗿, 1 game"]);
			expect(page.gameTitles()).toEqual(["Disco Elysium"]);
			expect(page.selectedInUrl).toBe("cine");
		}
	);

	it("goes back to the previous tag and ignores a click on the open one", async () => {
		await page.open();
		await user.dblClick(page.pill("short"));
		await page.settle();
		expect(page.gameTitles()).toEqual(["Inside", "Limbo"]);
		expect(page.calls(SHORT_GAMES)).toHaveLength(1);

		await page.goBack();

		expect(page.chosenPills()).toEqual(["cozy, 3 games"]);
		expect(page.gameTitles()).toEqual(["Gris", "Spiritfarer", "Unpacking"]);
	});

	it("never paints the late games of another tag", async () => {
		await page.open("/tags?tag=empty");
		page.hold(SHORT_GAMES);
		await user.click(page.pill("short"));
		await page.settle();
		const late = page.takeHeld();

		await user.click(page.pill("cozy"));
		await page.settle();

		expect(late.cancelled()).toBe(true);
		expect(page.gameTitles()).toEqual(["Gris", "Spiritfarer", "Unpacking"]);
	});

	it("links the covers and loads more only once per double click", async () => {
		const titles = Array.from(
			{ length: 30 },
			(_, index) => `Game ${String(index + 1).padStart(2, "0")}`
		);
		page.games = { cozy: gamesTitled(...titles) };
		await page.open();
		expect(page.gameTitles()).toHaveLength(24);
		expect(
			screen.getAllByRole("link", { name: "Game 01" })[0]
		).toHaveAttribute("href", "/games/game-01");

		await user.dblClick(screen.getByRole("button", { name: "Load more" }));
		await page.settle();

		expect(page.gameTitles()).toEqual(titles);
		expect(page.calls(COZY_GAMES)).toHaveLength(2);
		expect(
			screen.queryByRole("button", { name: "Load more" })
		).not.toBeInTheDocument();
	});

	it("invites to add games to an empty tag", async () => {
		await page.open("/tags?tag=empty");
		const panel = page.panel("empty");
		expect(
			panel.queryByRole("button", { name: "Surprise me" })
		).not.toBeInTheDocument();

		await user.click(panel.getByRole("button", { name: "Choose games" }));

		expect(
			await screen.findByRole("dialog", {
				name: "Add games to “empty”"
			})
		).toBeInTheDocument();
		await page.settle();
	});

	it("draws only from the Not started games of the open tag", async () => {
		await page.open();
		await user.click(page.pill("short"));
		await page.settle();

		await user.click(screen.getByRole("button", { name: "Surprise me" }));
		await page.settle();

		expect(
			screen.getByRole("dialog", { name: "Surprise me" })
		).toBeInTheDocument();
		expect(page.backlogQueries.at(-1)).toEqual({
			mood_tags: "short",
			status: "not_started"
		});
	});

	it("links to the tag in My Games from the menu", async () => {
		await page.open();
		await user.click(
			screen.getByRole("button", { name: "More actions for cozy" })
		);

		expect(
			await screen.findByRole("menuitem", { name: "Show in My Games" })
		).toHaveAttribute("href", "/backlog?mood_tags=cozy");
	});

	it("retries each zone on its own", async () => {
		page.failNext(COZY_GAMES);
		page.failNext("GET /tags/popular");
		page.popular = [{ tag: "co-op", code: "co-op", games: 1, players: 2 }];
		await page.open();
		expect(
			page.panel("cozy").getByText("Couldn't load these games")
		).toBeInTheDocument();
		const popular = within(
			screen.getByRole("region", { name: "Popular with other players" })
		);

		await user.click(popular.getByRole("button", { name: "Try again" }));
		await page.settle();
		expect(
			popular.getByRole("link", { name: "co-op, 1 game" })
		).toHaveAttribute("href", "/tags/co-op");
		expect(page.gameTitles()).toEqual([]);

		await user.click(
			page.panel("cozy").getByRole("button", { name: "Try again" })
		);
		await page.settle();
		expect(page.gameTitles()).toHaveLength(3);
	});

	it("keeps the tag of the URL through a failed load of the tags", async () => {
		page.failNext(MY_TAGS);
		await page.open("/tags?tag=short");
		expect(screen.getByText("Couldn't load your tags")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		await page.settle();

		expect(page.chosenPills()).toEqual(["short, 2 games"]);
	});

	it("moves to another tag when the open one was deleted elsewhere", async () => {
		await page.open("/tags?tag=cozy");
		page.tags = page.tags.filter(tag => tag.tag !== "short");

		await user.click(page.pill("short"));
		await page.settle();

		expect(page.toast.error).toHaveBeenCalledExactlyOnceWith(
			"This tag no longer exists."
		);
		expect(page.chosenPills()).toEqual(["cozy, 3 games"]);
		expect(page.selectedInUrl).toBe("cozy");
	});

	it("explains the unlimited tags only to premium users", async () => {
		page.isPremium.set(true);
		await page.open();

		expect(
			screen.getByRole("button", {
				name: /Premium perk: unlimited tags/
			})
		).toBeInTheDocument();
	});
});
