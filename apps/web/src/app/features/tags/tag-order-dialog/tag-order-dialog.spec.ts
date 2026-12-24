import "@testing-library/jest-dom/vitest";

import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type UserTag } from "../../../core/services/mood-tags.model";
import { TagOrderDialog } from "./tag-order-dialog";

function favorite(tag: string, favoriteOrder: number): UserTag {
	return {
		tag,
		code: tag,
		usageCount: 1,
		description: null,
		favoriteOrder,
		icon: null,
		color: null
	};
}

const cozy = favorite("cozy", 0);
const tense = favorite("tense", 1);
const short = favorite("short", 2);

async function renderDialog(tags: readonly UserTag[] = [cozy, tense, short]) {
	const reordered = vi.fn<(names: readonly string[]) => void>();
	const closed = vi.fn();
	const view = await render(TagOrderDialog, {
		inputs: { tags },
		on: { reordered, closed }
	});
	const apply = async (next: readonly UserTag[]) => {
		view.fixture.componentRef.setInput("tags", next);
		view.fixture.detectChanges();
		await view.fixture.whenStable();
	};
	return { apply, reordered, closed };
}

const button = (name: string) => screen.getByRole("button", { name });
const shownNames = () =>
	within(screen.getByRole("list"))
		.getAllByRole("listitem")
		.map(item => item.querySelector(".truncate")?.textContent);

describe("TagOrderDialog", () => {
	beforeEach(() => {
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
	});

	afterEach(() => vi.unstubAllGlobals());

	it("says the order is the one on the public profile", async () => {
		await renderDialog();

		expect(
			screen.getByRole("dialog", { name: "Order profile tags" })
		).toHaveAccessibleDescription(/public profile/);
	});

	it("emits the whole new order and shows only what it is given", async () => {
		const user = userEvent.setup();
		const { apply, reordered } = await renderDialog();

		await user.click(button("Move cozy down"));

		expect(reordered).toHaveBeenCalledExactlyOnceWith([
			"tense",
			"cozy",
			"short"
		]);
		expect(shownNames()).toEqual(["cozy", "tense", "short"]);

		await apply([tense, cozy, short]);
		expect(shownNames()).toEqual(["tense", "cozy", "short"]);
		expect(screen.getByRole("status")).toHaveTextContent(
			"cozy moved to position 2 of 3."
		);
	});

	it("keeps focus on the moved tag across repeated moves and a revert", async () => {
		const user = userEvent.setup();
		const { apply } = await renderDialog();

		await user.click(button("Move cozy down"));
		await apply([tense, cozy, short]);
		expect(button("Move cozy down")).toHaveFocus();

		await user.keyboard("{Enter}");
		await apply([tense, short, cozy]);
		expect(button("Move cozy down")).toHaveFocus();
		expect(button("Move cozy down")).toHaveAttribute(
			"aria-disabled",
			"true"
		);

		await apply([cozy, tense, short]);
		expect(button("Move cozy down")).toHaveFocus();
	});

	it("does nothing at the ends, however often they are pressed", async () => {
		const user = userEvent.setup();
		const { reordered } = await renderDialog();

		await user.dblClick(button("Move cozy up"));
		await user.tripleClick(button("Move short down"));

		expect(button("Move cozy up")).toHaveAttribute("aria-disabled", "true");
		expect(button("Move cozy down")).not.toHaveAttribute("aria-disabled");
		expect(reordered).not.toHaveBeenCalled();
		expect(screen.getByRole("status").textContent).toBe("");
	});

	it("survives a tag leaving the list while it has focus", async () => {
		const user = userEvent.setup();
		const { apply } = await renderDialog();

		await user.click(button("Move tense up"));
		await apply([cozy, short]);

		expect(shownNames()).toEqual(["cozy", "short"]);
	});

	it("says so when there are no favorites left", async () => {
		await renderDialog([]);

		expect(
			screen.getByText("You have no favorite tags.")
		).toBeInTheDocument();
	});

	it("closes with Done, Escape and the close button", async () => {
		const user = userEvent.setup();
		const { closed, reordered } = await renderDialog();

		await user.click(button("Done"));
		await user.click(button("Close Order profile tags"));
		button("Move cozy down").focus();
		await user.keyboard("{Escape}");

		expect(closed).toHaveBeenCalledTimes(3);
		expect(reordered).not.toHaveBeenCalled();
	});
});
