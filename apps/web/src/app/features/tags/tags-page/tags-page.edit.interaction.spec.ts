import "@testing-library/jest-dom/vitest";

import { screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { TagEditDialog } from "../tag-edit-dialog/tag-edit-dialog";
import { gamesTitled, TagsPageHarness, userTag } from "./tags-page.testing";

const UPDATE_COZY = "PATCH /users/me/mood-tags/cozy";
const DELETE_COZY = "DELETE /users/me/mood-tags/cozy";

describe("Tags page Edit and Delete", () => {
	let page: TagsPageHarness;
	let user: ReturnType<typeof userEvent.setup>;

	const unchanged = {
		name: "cozy",
		description: "After work",
		icon: "bolt",
		color: "rose"
	};

	beforeEach(() => {
		user = userEvent.setup();
		page = new TagsPageHarness();
		page.setUp();
		page.tags = [
			userTag("cozy", {
				description: "After work",
				icon: "bolt",
				color: "rose",
				favoriteOrder: 0
			}),
			userTag("short")
		];
		page.games = {
			cozy: gamesTitled("Gris"),
			short: gamesTitled("Limbo", "Inside")
		};
	});

	afterEach(() => page.tearDown());

	async function chooseAction(name: string) {
		await user.click(
			screen.getByRole("button", { name: "More actions for cozy" })
		);
		await user.click(await screen.findByRole("menuitem", { name }));
		await page.settle();
	}

	async function openEditor() {
		await chooseAction("Edit");
		return page.child(TagEditDialog);
	}

	async function openDeleteDialog() {
		await chooseAction("Delete");
		return screen.findByRole("dialog", { name: "Delete tag?" });
	}

	const icon = () => page.pill("cozy").querySelector("app-tag-icon");

	it("shows each tag with its icon and color", async () => {
		await page.open();

		expect(icon()).toHaveTextContent("bolt");
		expect(icon()).toHaveStyle({ color: "var(--color-view-rose)" });
		expect(
			page.panel("cozy").getByText("After work · 1 game")
		).toBeInTheDocument();
	});

	it("sends only what changed, once, and shows it after saving", async () => {
		await page.open();
		const editor = await openEditor();
		page.hold(UPDATE_COZY);

		editor.saved.emit({ ...unchanged, icon: "star", color: null });
		editor.saved.emit({ ...unchanged, icon: "rocket" });
		await page.settle();
		editor.closed.emit();
		await page.settle();

		expect(editor.saving()).toBe(true);
		expect(page.hasChild(TagEditDialog)).toBe(true);
		page.takeHeld().release();
		await page.settle();
		expect(page.calls(UPDATE_COZY)).toEqual([
			{ icon: "star", color: null }
		]);
		expect(page.hasChild(TagEditDialog)).toBe(false);
		expect(icon()).toHaveTextContent("star");
		expect(page.toast.success).toHaveBeenCalledWith("Tag updated.");
	});

	it("sends nothing when nothing changed", async () => {
		await page.open();
		const editor = await openEditor();

		editor.saved.emit({ ...unchanged, description: " After work " });
		await page.settle();

		expect(page.calls(UPDATE_COZY)).toEqual([]);
		expect(page.hasChild(TagEditDialog)).toBe(false);
	});

	it("keeps the dialog open when saving fails", async () => {
		await page.open();
		const editor = await openEditor();
		page.failNext(UPDATE_COZY);

		editor.saved.emit({ ...unchanged, icon: "star" });
		await page.settle();

		expect(page.child(TagEditDialog)).toBe(editor);
		expect(editor.saving()).toBe(false);
		expect(icon()).toHaveTextContent("bolt");
		expect(page.toast.error).toHaveBeenCalledWith("The server said no.");
	});

	it("follows a renamed tag in the URL without a new history entry", async () => {
		await page.open("/tags?tag=short");
		await user.click(page.pill("cozy"));
		await page.settle();
		const editor = await openEditor();

		editor.saved.emit({ ...unchanged, name: "co zy & co" });
		await page.settle();

		expect(page.selectedInUrl).toBe("co-zy-and-co");
		expect(page.chosenPills()).toEqual([
			"co zy & co, 1 game, on your profile"
		]);
		expect(page.gameTitles()).toEqual(["Gris"]);
		await page.goBack();
		expect(page.selectedInUrl).toBe("short");
	});

	it("opens the merged tag when the new name was already taken", async () => {
		await page.open();
		const editor = await openEditor();

		editor.saved.emit({ ...unchanged, name: "short" });
		await page.settle();

		expect(page.pillNames()).toEqual(["short, 3 games"]);
		expect(page.selectedInUrl).toBe("short");
		expect(page.gameTitles()).toEqual(["Limbo", "Inside", "Gris"]);
	});

	it("does not pull back a user who left while the rename was saving", async () => {
		await page.open();
		const editor = await openEditor();
		page.hold(UPDATE_COZY);
		editor.saved.emit({ ...unchanged, name: "calm" });
		await page.settle();

		await page.navigate("/start");
		page.takeHeld().release();
		await page.settle();

		expect(page.url).toBe("/start");
	});

	it("deletes once on a double click and opens the next tag", async () => {
		await page.open();
		const dialog = await openDeleteDialog();

		await user.dblClick(
			within(dialog).getByRole("button", { name: "Delete" })
		);
		await page.settle();

		expect(page.calls(DELETE_COZY)).toHaveLength(1);
		expect(page.pillNames()).toEqual(["short, 2 games"]);
		expect(page.selectedInUrl).toBe("short");
		expect(page.gameTitles()).toEqual(["Limbo", "Inside"]);
	});

	it("keeps the tag when the user backs out or the server fails", async () => {
		await page.open();
		await user.click(
			within(await openDeleteDialog()).getByRole("button", {
				name: "Cancel"
			})
		);
		await page.settle();
		expect(page.calls(DELETE_COZY)).toHaveLength(0);

		page.failNext(DELETE_COZY);
		await user.click(
			within(await openDeleteDialog()).getByRole("button", {
				name: "Delete"
			})
		);
		await page.settle();

		expect(page.pill("cozy")).toBeInTheDocument();
		expect(page.toast.error).toHaveBeenCalledWith("The server said no.");
	});

	it("shows the empty page after deleting the last tag", async () => {
		page.tags = page.tags.slice(0, 1);
		await page.open();

		await user.click(
			within(await openDeleteDialog()).getByRole("button", {
				name: "Delete"
			})
		);
		await page.settle();

		expect(screen.getByText("No tags yet")).toBeInTheDocument();
		expect(page.url).toBe("/tags");
		expect(page.toast.error).not.toHaveBeenCalled();
	});
});
