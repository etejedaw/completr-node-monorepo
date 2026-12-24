import "@testing-library/jest-dom/vitest";

import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { gamesTitled, TagsPageHarness, userTag } from "./tags-page.testing";

const ADD_TO_COZY = "POST /users/me/mood-tags/cozy/games";

describe("Tags page New tag and Add games", () => {
	let page: TagsPageHarness;
	let user: ReturnType<typeof userEvent.setup>;

	beforeEach(() => {
		user = userEvent.setup();
		page = new TagsPageHarness();
		page.setUp();
		page.tags = [userTag("cozy"), userTag("short")];
		page.games = { cozy: gamesTitled("Gris") };
		page.library = [{ id: "celeste", title: "Celeste" }];
	});

	afterEach(() => page.tearDown());

	async function pickCeleste() {
		const dialog = await screen.findByRole("dialog", {
			name: "Add games to “cozy”"
		});
		await page.settle();
		await user.click(
			within(dialog).getByRole("checkbox", { name: "Celeste" })
		);
		return within(dialog).getByRole("button", { name: "Add 1 game" });
	}

	async function createTag(name: string) {
		await user.click(screen.getByRole("button", { name: "New tag" }));
		const dialog = await screen.findByRole("dialog", { name: "New tag" });
		await user.type(within(dialog).getByLabelText("Name"), name);
		await user.dblClick(
			within(dialog).getByRole("button", { name: "Create" })
		);
		await page.settle();
	}

	it("updates the count and the covers of the open tag, once per double click", async () => {
		await page.open();
		await user.click(screen.getByRole("button", { name: "Add games" }));

		await user.dblClick(await pickCeleste());
		await page.settle();

		expect(page.calls(ADD_TO_COZY)).toEqual([{ gameIds: ["celeste"] }]);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(page.chosenPills()).toEqual(["cozy, 2 games"]);
		expect(page.gameTitles()).toEqual(["Gris", "Celeste"]);
		expect(page.toast.success).toHaveBeenCalledWith(
			"Added 1 game to “cozy”.",
			8000
		);
	});

	it("closes the dialog and reloads when the tag was deleted in another tab", async () => {
		await page.open();
		await user.click(screen.getByRole("button", { name: "Add games" }));
		const add = await pickCeleste();
		page.tags = [];

		await user.click(add);
		await page.settle();

		expect(page.toast.error).toHaveBeenCalledWith(
			"This tag no longer exists."
		);
		expect(screen.getByText("No tags yet")).toBeInTheDocument();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("opens a tag right after creating it and offers adding games", async () => {
		await page.open();

		await createTag("rainy");

		expect(page.calls("POST /users/me/mood-tags")).toHaveLength(1);
		expect(page.chosenPills()).toEqual(["rainy, 0 games"]);
		expect(page.selectedInUrl).toBe("rainy");
		expect(
			page.panel("rainy").getByText("No games here yet")
		).toBeInTheDocument();
		expect(
			page.panel("rainy").queryByRole("button", { name: "Surprise me" })
		).not.toBeInTheDocument();

		page.toast.success.mock.calls.at(-1)![1]!.action!.run();
		await page.settle();
		expect(
			screen.getByRole("dialog", { name: "Add games to “rainy”" })
		).toBeInTheDocument();
	});

	it("invites to create the first tag and still shows the popular ones", async () => {
		page.tags = [];
		page.popular = [
			{ tag: "co-op", code: "co-op", games: 12, players: 30 }
		];
		await page.open();

		await user.click(
			screen.getByRole("button", { name: "Create your first tag" })
		);

		expect(
			await screen.findByRole("dialog", { name: "New tag" })
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "co-op, 12 games", hidden: true })
		).toBeInTheDocument();
	});

	it("renames the tag instead of adding another when only the symbols change", async () => {
		await page.open("/tags?tag=short");

		await createTag("cozy 🔥");

		expect(page.chosenPills()).toEqual(["cozy 🔥, 1 game"]);
		expect(page.gameTitles()).toEqual(["Gris"]);
		expect(page.selectedInUrl).toBe("cozy");
		expect(page.toast.success).toHaveBeenCalledWith(
			"Tag updated.",
			expect.anything()
		);
	});

	it("goes back to the tags when the offer is taken after leaving the page", async () => {
		await page.open();
		await createTag("rainy");
		await page.navigate("/start");
		const navigate = vi
			.spyOn(TestBed.inject(Router), "navigate")
			.mockResolvedValue(true);

		page.toast.success.mock.calls.at(-1)![1]!.action!.run();

		expect(navigate).toHaveBeenCalledWith(["/tags"]);
	});
});
