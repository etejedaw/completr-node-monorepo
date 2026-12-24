import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type UserTag } from "../../../core/services/mood-tags.model";
import { TagPicker } from "./tag-picker";

const PILL_WIDTH = 100;

function userTag(index: number, description: string | null = null): UserTag {
	return {
		tag: `tag ${index}`,
		code: `tag-${index}`,
		usageCount: index,
		description,
		favoriteOrder: null,
		icon: null,
		color: null
	};
}

const userTags = (count: number) =>
	Array.from({ length: count }, (_, index) => userTag(index + 1));

describe("TagPicker", () => {
	let listWidth: number;
	let resized: () => void;

	beforeEach(() => {
		listWidth = 208;
		vi.stubGlobal(
			"ResizeObserver",
			class {
				constructor(private readonly callback: () => void) {}
				observe(element: Element) {
					if (element.tagName === "UL") resized = this.callback;
				}
				disconnect = vi.fn();
			}
		);
		vi.spyOn(
			HTMLElement.prototype,
			"getBoundingClientRect"
		).mockImplementation(function (this: HTMLElement) {
			const width = this.tagName === "UL" ? listWidth : PILL_WIDTH;
			return { width } as DOMRect;
		});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	async function renderPicker(tags: UserTag[], selected = tags[0]) {
		const picked = vi.fn();
		const view = await render(TagPicker, {
			inputs: {
				tags,
				selected,
				favorites: new Set<string>(),
				label: "Your tags"
			},
			on: { picked }
		});
		await view.fixture.whenStable();
		return { ...view, picked };
	}

	const shownTags = () =>
		screen
			.getAllByRole("button", { name: /^tag / })
			.map(pill => pill.getAttribute("aria-label")?.split(",")[0]);
	const filter = () =>
		screen.getByRole("textbox", {
			name: "Filter tags by name or description"
		});

	it("has no Show all when three rows are enough", async () => {
		await renderPicker(userTags(6));

		expect(shownTags()).toHaveLength(6);
		expect(
			screen.queryByRole("button", { name: "Show all" })
		).not.toBeInTheDocument();
	});

	it("shows the rest and hides it again", async () => {
		const user = userEvent.setup();
		await renderPicker(userTags(9));
		expect(shownTags()).toHaveLength(6);

		await user.click(screen.getByRole("button", { name: "Show all" }));
		expect(shownTags()).toHaveLength(9);

		await user.click(screen.getByRole("button", { name: "Show less" }));
		expect(shownTags()).toHaveLength(6);
	});

	it("keeps a chosen tag from the last rows in sight", async () => {
		const tags = userTags(9);
		await renderPicker(tags, tags[8]);

		expect(shownTags()).toContain("tag 9");
		expect(
			screen.getByRole("button", { pressed: true })
		).toHaveAccessibleName("tag 9, 9 games");
	});

	it("fits the pills again when the width changes", async () => {
		const { fixture } = await renderPicker(userTags(9));

		listWidth = 400;
		resized();
		await fixture.whenStable();

		expect(shownTags()).toHaveLength(9);
		expect(
			screen.queryByRole("button", { name: "Show all" })
		).not.toBeInTheDocument();
	});

	it("offers the filter only with more than 15 tags", async () => {
		const { rerender } = await renderPicker(userTags(15));
		expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

		await rerender({ inputs: { tags: userTags(16) }, partialUpdate: true });

		expect(filter()).toBeInTheDocument();
	});

	it("filters by name or description and recovers from no matches", async () => {
		const user = userEvent.setup();
		await renderPicker([...userTags(15), userTag(16, "Rainy SUNDAYS")]);

		await user.type(filter(), "  sunday ");
		expect(shownTags()).toEqual(["tag 16"]);

		await user.type(filter(), "%%[[(");
		expect(screen.getByText("No matches found")).toBeInTheDocument();

		await user.click(
			screen.getAllByRole("button", { name: "Clear search" }).at(-1)!
		);
		expect(filter()).toHaveValue("");
		expect(shownTags()).toHaveLength(6);
	});

	it("keeps the filter when picking a match and drops it when the chosen tag is outside", async () => {
		const user = userEvent.setup();
		const tags = userTags(16);
		const { rerender, picked } = await renderPicker(tags);
		await user.type(filter(), "tag 16");
		await user.click(screen.getByRole("button", { name: /^tag 16,/ }));
		expect(picked).toHaveBeenCalledExactlyOnceWith("tag-16");

		await rerender({ inputs: { selected: tags[15] }, partialUpdate: true });
		expect(filter()).toHaveValue("tag 16");

		await rerender({ inputs: { selected: tags[2] }, partialUpdate: true });
		expect(filter()).toHaveValue("");
	});

	it("keeps what the user typed when only the count of the chosen tag changes", async () => {
		const user = userEvent.setup();
		const tags = userTags(16);
		const { rerender } = await renderPicker(tags);
		await user.type(filter(), "tag 9");

		await rerender({
			inputs: { selected: { ...tags[0], usageCount: 50 } },
			partialUpdate: true
		});

		expect(filter()).toHaveValue("tag 9");
	});
});
