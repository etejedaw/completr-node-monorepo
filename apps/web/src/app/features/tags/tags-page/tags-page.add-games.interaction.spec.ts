import "@testing-library/jest-dom/vitest";

import { HttpErrorResponse, provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";
import { of, throwError } from "rxjs";

import { AuthService } from "../../../core/services/auth";
import { MoodTagsService } from "../../../core/services/mood-tags";
import { type UserTag } from "../../../core/services/mood-tags.model";
import { ToastService } from "../../../core/services/toast";
import { type ToastOptions } from "../../../core/services/toast.model";
import { ViewportService } from "../../../core/services/viewport";
import { tagCode } from "../../../shared/utils/tag-code";
import { TagLibraryService } from "../tag-library";
import TagsPage from "./tags-page";

function userTag(tag: string, usageCount: number): UserTag {
	return {
		tag,
		code: tagCode(tag),
		usageCount,
		description: null,
		favoriteOrder: null,
		icon: null,
		color: null
	};
}

describe("Tags page Add games", () => {
	const toast = {
		success: vi.fn<(message: string, options?: ToastOptions) => void>(),
		info: vi.fn(),
		warning: vi.fn(),
		error: vi.fn()
	};
	const moodTags = {
		getMyTags: vi.fn(),
		getPopularTags: vi.fn(() => of([])),
		createTag: vi.fn(),
		addGamesToTag: vi.fn()
	};

	async function renderPage() {
		return render(TagsPage, {
			providers: [
				provideRouter([{ path: "tags", children: [] }]),
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: ToastService, useValue: toast },
				{
					provide: ViewportService,
					useValue: { isMobile: signal(false) }
				},
				{ provide: MoodTagsService, useValue: moodTags },
				{
					provide: TagLibraryService,
					useValue: {
						getPage: () =>
							of({
								games: [
									{ id: "g1", title: "Celeste", moodTags: [] }
								],
								hasMore: false
							})
					}
				},
				{
					provide: AuthService,
					useValue: {
						isPremium: signal(false),
						hasPremiumFeature: () => false
					}
				}
			]
		});
	}

	async function addCeleste(user: ReturnType<typeof userEvent.setup>) {
		const dialog = await screen.findByRole("dialog", {
			name: "Add games to “cozy”"
		});
		await user.click(
			within(dialog).getByRole("checkbox", { name: "Celeste" })
		);
		await user.click(
			within(dialog).getByRole("button", { name: "Add 1 game" })
		);
	}

	async function createCozy(user: ReturnType<typeof userEvent.setup>) {
		await user.click(screen.getAllByRole("button", { name: "New tag" })[0]);
		const dialog = await screen.findByRole("dialog", { name: "New tag" });
		await user.type(within(dialog).getByLabelText("Name"), "cozy");
		await user.click(
			within(dialog).getByRole("button", { name: "Create" })
		);
		return toast.success.mock.calls.at(-1)![1]!.action!;
	}

	beforeEach(() => {
		vi.clearAllMocks();
		moodTags.getMyTags.mockReturnValue(of([userTag("cozy", 2)]));
		moodTags.createTag.mockReturnValue(of(userTag("cozy", 0)));
	});

	it("updates the count of the tag and reports the skipped games", async () => {
		const user = userEvent.setup();
		moodTags.addGamesToTag.mockReturnValue(
			of({
				tag: "cozy",
				code: "cozy",
				usageCount: 7,
				added: [],
				alreadyTagged: [],
				skipped: [{ id: "g1", code: "MOOD_TAGS_TOO_MANY" }]
			})
		);
		await renderPage();
		expect(screen.getByText("2 games")).toBeInTheDocument();

		await user.click(
			screen.getByRole("button", { name: "Add games to cozy" })
		);
		await addCeleste(user);

		expect(moodTags.addGamesToTag).toHaveBeenCalledExactlyOnceWith("cozy", [
			"g1"
		]);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(screen.getByText("7 games")).toBeInTheDocument();
		expect(toast.warning).toHaveBeenCalledWith(
			"No games were added to “cozy”. 1 skipped: it already has 10 tags.",
			8000
		);
	});

	it("closes the dialog and reloads when the tag was deleted in another tab", async () => {
		const user = userEvent.setup();
		moodTags.addGamesToTag.mockReturnValue(
			throwError(() => new HttpErrorResponse({ status: 404 }))
		);
		await renderPage();
		moodTags.getMyTags.mockReturnValue(of([]));

		await user.click(
			screen.getByRole("button", { name: "Add games to cozy" })
		);
		await addCeleste(user);

		expect(toast.error).toHaveBeenCalledWith("This tag no longer exists.");
		expect(screen.getByText("No tags yet")).toBeInTheDocument();
	});

	it("offers adding games right after creating a tag", async () => {
		const user = userEvent.setup();
		const { fixture } = await renderPage();

		const action = await createCozy(user);
		expect(action.label).toBe("Add games");
		action.run();
		fixture.detectChanges();

		expect(
			await screen.findByRole("dialog", { name: "Add games to “cozy”" })
		).toBeInTheDocument();
	});

	it("goes back to the tags when the offer is taken after leaving the page", async () => {
		const user = userEvent.setup();
		const { fixture } = await renderPage();
		const navigate = vi
			.spyOn(TestBed.inject(Router), "navigate")
			.mockResolvedValue(true);

		const action = await createCozy(user);
		fixture.destroy();
		action.run();

		expect(navigate).toHaveBeenCalledWith(["/tags"]);
	});
});
