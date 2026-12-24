import "@testing-library/jest-dom/vitest";

import { screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { TagOrderDialog } from "../tag-order-dialog/tag-order-dialog";
import { gamesTitled, TagsPageHarness, userTag } from "./tags-page.testing";

const SAVE_FAVORITES = "PUT /users/me/mood-tags/favorites";

describe("Tags page favorites", () => {
	let page: TagsPageHarness;

	const star = (tag: string) =>
		screen.getByRole("button", { name: `Show ${tag} on your profile` });
	const order = () => page.pillNames().map(name => name?.split(",")[0]);
	const savedFavorites = () =>
		page
			.calls(SAVE_FAVORITES)
			.map(body => (body as { tags: string[] }).tags);

	beforeEach(() => {
		page = new TagsPageHarness();
		page.setUp();
		page.tags = [
			userTag("cozy", { favoriteOrder: 1 }),
			userTag("relaxing", { favoriteOrder: 0 }),
			userTag("short"),
			userTag("brutal"),
			userTag("retro"),
			userTag("story")
		];
		page.games = { story: gamesTitled("Gris", "Limbo") };
	});

	afterEach(() => page.tearDown());

	it("puts favorites first in their order and then the rest by use and name", async () => {
		await page.open();

		expect(page.pillNames()).toEqual([
			"relaxing, 0 games, on your profile",
			"cozy, 0 games, on your profile",
			"story, 2 games",
			"brutal, 0 games",
			"retro, 0 games",
			"short, 0 games"
		]);
	});

	it("adds a favorite at the end and a double click on the star does not undo it", async () => {
		const user = userEvent.setup();
		await page.open("/tags?tag=short");
		page.hold(SAVE_FAVORITES);

		await user.dblClick(star("short"));
		await page.settle();

		expect(order().slice(0, 3)).toEqual(["relaxing", "cozy", "short"]);
		page.takeHeld().release();
		await page.settle();
		expect(savedFavorites()).toEqual([["relaxing", "cozy", "short"]]);
		expect(star("short")).toHaveAttribute("aria-pressed", "true");
	});

	it("keeps the same tag open when it stops being the first favorite", async () => {
		const user = userEvent.setup();
		await page.open();
		expect(page.selectedInUrl).toBe("relaxing");

		await user.click(star("relaxing"));
		await page.settle();

		expect(order()[0]).toBe("cozy");
		expect(page.chosenPills()).toEqual(["relaxing, 0 games"]);
	});

	it("stops at 5 favorites and explains why on the star", async () => {
		const user = userEvent.setup();
		await page.open();
		for (const tag of ["short", "brutal", "retro"]) {
			await user.click(page.pill(tag));
			await page.settle();
			await user.click(star(tag));
			await page.settle();
		}

		await user.click(page.pill("story"));
		await page.settle();
		await user.click(star("story"));
		await page.settle();

		expect(star("story")).toHaveAttribute("aria-disabled", "true");
		expect(star("story")).toHaveAttribute(
			"title",
			"You can show up to 5 tags on your profile"
		);
		expect(savedFavorites()).toHaveLength(3);
		expect(savedFavorites().at(-1)).toEqual([
			"relaxing",
			"cozy",
			"short",
			"brutal",
			"retro"
		]);
	});

	it("puts a favorite back when the server fails to remove it", async () => {
		const user = userEvent.setup();
		await page.open("/tags?tag=cozy");
		page.failNext(SAVE_FAVORITES);

		await user.click(star("cozy"));
		await page.settle();

		expect(star("cozy")).toHaveAttribute("aria-pressed", "true");
		expect(order().slice(0, 2)).toEqual(["relaxing", "cozy"]);
		expect(page.toast.error).toHaveBeenCalledWith(
			"Couldn't save your favorite tags. Try again."
		);
	});

	it("offers to order the profile tags only with two or more", async () => {
		const user = userEvent.setup();
		await page.open("/tags?tag=cozy");
		expect(
			screen.getByRole("button", { name: "Order profile tags" })
		).toBeInTheDocument();

		await user.click(star("cozy"));
		await page.settle();

		expect(
			screen.queryByRole("button", { name: "Order profile tags" })
		).not.toBeInTheDocument();
	});

	it("applies every move of the order dialog and saves only the last order of a burst", async () => {
		const user = userEvent.setup();
		page.tags = page.tags.map((tag, index) => ({
			...tag,
			favoriteOrder: index < 3 ? index : null
		}));
		await page.open();
		page.hold(SAVE_FAVORITES);
		await user.click(
			screen.getByRole("button", { name: "Order profile tags" })
		);
		const dialog = page.child(TagOrderDialog);

		dialog.reordered.emit(["cozy", "short", "relaxing"]);
		dialog.reordered.emit(["short", "cozy", "relaxing"]);
		dialog.reordered.emit(["short", "relaxing", "cozy"]);
		await page.settle();

		expect(dialog.tags().map(tag => tag.tag)).toEqual([
			"short",
			"relaxing",
			"cozy"
		]);
		page.takeHeld().release();
		await page.settle();
		page.takeHeld().release();
		await page.settle();
		expect(savedFavorites()).toEqual([
			["cozy", "short", "relaxing"],
			["short", "relaxing", "cozy"]
		]);

		dialog.closed.emit();
		await page.settle();
		expect(page.hasChild(TagOrderDialog)).toBe(false);
		expect(order().slice(0, 3)).toEqual(["short", "relaxing", "cozy"]);
	});
});
