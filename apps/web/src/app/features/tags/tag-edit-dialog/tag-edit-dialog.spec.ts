import "@testing-library/jest-dom/vitest";

import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type UserTag } from "../../../core/services/mood-tags.model";
import { TagEditDialog } from "./tag-edit-dialog";

const cozy: UserTag = {
	tag: "cozy",
	code: "cozy",
	usageCount: 4,
	description: "Rainy days",
	favoriteOrder: null,
	icon: null,
	color: null
};

async function renderDialog(tag: UserTag = cozy, saving = false) {
	const saved = vi.fn();
	const closed = vi.fn();
	const view = await render(TagEditDialog, {
		inputs: { tag, saving },
		on: { saved, closed }
	});
	const reload = (inputs: { tag?: UserTag; saving?: boolean }) => {
		for (const [name, value] of Object.entries(inputs))
			view.fixture.componentRef.setInput(name, value);
		view.fixture.detectChanges();
	};
	return { reload, saved, closed };
}

const nameField = () => screen.getByLabelText("Name");
const descriptionField = () => screen.getByLabelText(/^Description/);
const save = () => screen.getByRole("button", { name: "Save" });
const iconGroup = () => screen.getByRole("group", { name: /^Icon/ });
const colorGroup = () => screen.getByRole("group", { name: /^Color/ });

describe("TagEditDialog", () => {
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

	it("starts on the saved values with the name focused", async () => {
		await renderDialog({ ...cozy, icon: "star", color: "teal" });

		expect(nameField()).toHaveValue("cozy");
		expect(nameField()).toHaveFocus();
		expect(descriptionField()).toHaveValue("Rainy days");
		expect(
			within(iconGroup()).getByRole("button", { name: "Star" })
		).toHaveAttribute("aria-pressed", "true");
		expect(
			within(colorGroup()).getByRole("button", { name: "Teal" })
		).toHaveAttribute("aria-pressed", "true");
	});

	it("tells who can read the description", async () => {
		await renderDialog();

		expect(descriptionField()).toHaveAccessibleDescription(
			/anyone who can see your Tags section can read it/
		);
	});

	it("saves the trimmed name and the last icon and color picked", async () => {
		const user = userEvent.setup();
		const { saved } = await renderDialog();

		await user.clear(nameField());
		await user.type(nameField(), "  snug  ");
		await user.clear(descriptionField());
		for (const name of ["Flag", "Medal", "Eye"])
			await user.click(within(iconGroup()).getByRole("button", { name }));
		for (const name of ["Gray", "Sky blue"])
			await user.click(
				within(colorGroup()).getByRole("button", { name })
			);
		await user.click(save());

		expect(saved).toHaveBeenCalledExactlyOnceWith({
			name: "snug",
			description: "",
			icon: "visibility",
			color: "sky"
		});
	});

	it("treats a color the picker does not offer as no color", async () => {
		await renderDialog({ ...cozy, color: "#ff00ff" });

		expect(
			within(colorGroup()).getByRole("button", { name: "No color" })
		).toHaveAttribute("aria-pressed", "true");
	});

	it("focuses the name when it is blank or unreadable", async () => {
		const user = userEvent.setup();
		const { saved } = await renderDialog();

		await user.clear(nameField());
		await user.type(nameField(), "   ");
		await user.click(save());
		expect(screen.getByText("Give the tag a name.")).toBeInTheDocument();
		expect(nameField()).toHaveFocus();

		await user.clear(nameField());
		await user.type(nameField(), "!!!{Enter}");
		expect(
			screen.getByText("Use at least one letter, number or emoji.")
		).toBeInTheDocument();
		expect(saved).not.toHaveBeenCalled();
	});

	it("focuses the description when it is the only invalid field", async () => {
		const user = userEvent.setup();
		const { saved } = await renderDialog({
			...cozy,
			description: "x".repeat(256)
		});

		await user.click(save());

		expect(descriptionField()).toHaveFocus();
		expect(saved).not.toHaveBeenCalled();
	});

	it("keeps an old punctuation or long name but caps a new one", async () => {
		const user = userEvent.setup();
		const { saved } = await renderDialog({
			...cozy,
			tag: "... play with friends ..."
		});

		await user.click(save());
		expect(saved).toHaveBeenCalledTimes(1);

		await user.clear(nameField());
		await user.type(nameField(), "x".repeat(20));
		expect(nameField()).toHaveValue("x".repeat(15));
	});

	it("cannot be closed or sent again while saving", async () => {
		const user = userEvent.setup();
		const { saved, closed } = await renderDialog(cozy, true);

		await user.dblClick(screen.getByRole("button", { name: "Saving…" }));
		await user.type(nameField(), "{Enter}{Enter}{Escape}");
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		await user.click(
			screen.getByRole("button", { name: "Close Edit tag" })
		);

		expect(saved).not.toHaveBeenCalled();
		expect(closed).not.toHaveBeenCalled();
	});

	it("keeps the draft when a save fails", async () => {
		const user = userEvent.setup();
		const { reload, saved } = await renderDialog();

		await user.type(nameField(), "er");
		await user.click(save());
		reload({ saving: true });
		reload({ saving: false });
		await user.click(save());

		expect(nameField()).toHaveValue("cozyer");
		expect(saved).toHaveBeenCalledTimes(2);
	});

	it("keeps what is being typed through a reload of the tag", async () => {
		const user = userEvent.setup();
		const { reload, saved } = await renderDialog();

		await user.type(nameField(), "er");
		await user.click(
			within(iconGroup()).getByRole("button", { name: "Bolt" })
		);
		reload({ tag: { ...cozy, usageCount: 5 } });
		reload({ tag: { ...cozy, description: "Sunny days", color: "rose" } });
		await user.click(save());

		expect(saved).toHaveBeenCalledExactlyOnceWith({
			name: "cozyer",
			description: "Sunny days",
			icon: "bolt",
			color: "rose"
		});
	});

	it("closes on Cancel, Escape and the close button", async () => {
		const user = userEvent.setup();
		const { saved, closed } = await renderDialog();

		await user.type(nameField(), "er");
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		await user.type(nameField(), "{Escape}");
		await user.click(
			screen.getByRole("button", { name: "Close Edit tag" })
		);

		expect(closed).toHaveBeenCalledTimes(3);
		expect(saved).not.toHaveBeenCalled();
	});
});
