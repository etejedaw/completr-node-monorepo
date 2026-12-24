import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	signal,
	type WritableSignal
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../../environments/environment";
import {
	type Rewind,
	type RewindPremiumAccess
} from "../../../../core/models/rewind.model";
import { ToastService } from "../../../../core/services/toast";
import {
	SUPPRESS_CONFLICT_TOAST,
	SUPPRESS_RATE_LIMIT_TOAST
} from "../../../../shared/utils/validation-errors";
import { RewindGenerateDialog } from "./rewind-generate-dialog";
import { injectRewindGenerateFlow } from "./rewind-generate-flow";

const api = environment.apiUrl;
const generateUrl = `${api}/users/me/rewinds/2026`;
const rewindUrl = `${api}/users/ada/rewinds/2026`;

function rewindFixture(overrides: Partial<Rewind> = {}): Rewind {
	return {
		year: 2026,
		persona: "finisher",
		user: { username: "ada", name: "Ada", avatarUrl: null, role: "user" },
		isSpotlight: true,
		otherYears: [],
		totals: {
			finished: 3,
			abandoned: 0,
			started: 4,
			hoursPlayed: 40,
			platinums: null,
			finishRate: null,
			averageRating: null,
			genresPlayed: 2,
			platformsPlayed: 1
		},
		finishedGames: [],
		abandonedGames: [],
		platinumGames: null,
		topTags: null,
		highlights: {
			topRated: null,
			bestRatio: null,
			longest: null,
			fastest: null,
			favoriteGenre: null,
			topPlatform: null,
			busiestMonth: null,
			firstFinished: null,
			lastFinished: null,
			topGenres: [],
			topPlatforms: [],
			longestStreak: null,
			classic: null
		},
		yearMix: {
			lengthMix: [],
			releaseDecades: [],
			gamesWithoutHours: 0,
			gamesWithoutRelease: 0
		},
		language: "en",
		generatedAt: "2026-12-02T10:00:00.000Z",
		design: "2026",
		frozenAt: null,
		aiRecap: null,
		premiumStats: null,
		premiumAccessKind: null,
		ownerControls: {
			includesPrivateRuns: false,
			includesNotes: false,
			regenerationsLeft: 1,
			graceEndsAt: null,
			canRegenerate: true,
			regenerationBlockedBy: null,
			aiRecapState: "unavailable",
			periodOpen: true,
			periodStatus: "open",
			closesAt: "2027-01-31",
			frozenAt: null
		},
		premiumAccess: { allowed: false, source: null, expiresAt: null },
		...overrides
	};
}

let isPremium: WritableSignal<boolean>;
let canWriteAiRecap: WritableSignal<boolean>;

@Component({
	imports: [RewindGenerateDialog],
	template: `
		<button type="button" (click)="flow.open()">Open generator</button>
		@if (flow.isOpen()) {
			<app-rewind-generate-dialog
				username="ada"
				[year]="year()"
				[rewind]="flow.latestRewind()"
				[premiumAccess]="premiumAccess()"
				[canWriteAiRecap]="canWriteAiRecap()"
				[pending]="flow.isPending()"
				[error]="flow.error()"
				(submitted)="flow.submit($event)"
				(closed)="flow.close()"
			/>
		}
	`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class GeneratorHost {
	readonly current = signal<Rewind | null>(null);
	readonly year = signal(2026);
	readonly canWriteAiRecap = computed(() => canWriteAiRecap());
	readonly premiumAccess = computed<RewindPremiumAccess>(() => ({
		allowed: isPremium(),
		source: isPremium() ? "feature-grant" : null,
		expiresAt: null
	}));
	readonly generated: Rewind[] = [];
	readonly finishedInDialog: Rewind[] = [];
	readonly flow = injectRewindGenerateFlow({
		username: () => "ada",
		year: () => this.year(),
		rewind: () => this.current(),
		onGenerated: rewind => this.generated.push(rewind),
		onFinishedInDialog: rewind => this.finishedInDialog.push(rewind)
	});
}

describe("RewindGenerateDialog", () => {
	let httpTesting: HttpTestingController;
	let toast: {
		success: ReturnType<typeof vi.fn>;
		error: ReturnType<typeof vi.fn>;
		warning: ReturnType<typeof vi.fn>;
	};

	async function renderHost(current: Rewind | null = null) {
		const result = await render(GeneratorHost, {
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				provideRouter([]),
				{ provide: ToastService, useValue: toast }
			]
		});
		result.fixture.componentInstance.current.set(current);
		httpTesting = TestBed.inject(HttpTestingController);
		return result.fixture.componentInstance;
	}

	async function openDialog(name = "Generate your 2026 Rewind") {
		await userEvent.click(
			screen.getByRole("button", { name: "Open generator" })
		);
		return screen.findByRole("dialog", { name });
	}

	function dialogNamed(name = "Generate your 2026 Rewind") {
		return screen.queryByRole("dialog", { name });
	}

	function pendingGenerations() {
		return httpTesting.match(generateUrl);
	}

	beforeEach(() => {
		isPremium = signal(false);
		canWriteAiRecap = signal(true);
		toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn() };
		vi.spyOn(performance, "now").mockReturnValue(10_000);
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		httpTesting.verify();
	});

	it("generates the first Rewind in English without private runs by default", async () => {
		const host = await renderHost();
		const dialog = await openDialog();

		expect(
			within(dialog).getByRole("radio", { name: "English" })
		).toHaveAttribute("aria-checked", "true");
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		const [request] = pendingGenerations();
		expect(request.request.method).toBe("POST");
		expect(request.request.body).toEqual({
			language: "en",
			includePrivateRuns: false,
			includeNotes: false,
			writeAiRecap: false,
			expectedGeneratedAt: null
		});
		const rewind = rewindFixture();
		request.flush({ data: rewind });

		await waitFor(() => expect(dialogNamed()).toBeNull());
		expect(host.generated).toEqual([rewind]);
		expect(host.finishedInDialog).toEqual([rewind]);
		expect(toast.success).not.toHaveBeenCalled();
	});

	it("sends a single request on a double or triple click of Generate", async () => {
		await renderHost();
		const dialog = await openDialog();
		const generate = within(dialog).getByRole("button", {
			name: "Generate"
		});

		await userEvent.dblClick(generate);
		await userEvent.tripleClick(generate);

		const requests = pendingGenerations();
		expect(requests).toHaveLength(1);
		expect(
			within(dialog).getByRole("button", { name: "Rewinding…" })
		).toBeDisabled();
		requests[0].flush({ data: rewindFixture() });
	});

	it("shows a short progress line to a free user and the long one to premium", async () => {
		await renderHost();
		let dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		expect(within(dialog).getByRole("status")).toHaveTextContent(
			"Rewinding your year…"
		);
		expect(within(dialog).getByRole("status")).not.toHaveTextContent(
			"up to a minute"
		);
		pendingGenerations()[0].flush({ data: rewindFixture() });
		await waitFor(() => expect(dialogNamed()).toBeNull());

		isPremium.set(true);
		dialog = await openDialog("Regenerate your 2026 Rewind");
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Regenerate" })
		);
		expect(within(dialog).getByRole("status")).toHaveTextContent(
			"this can take up to a minute"
		);
		pendingGenerations()[0].flush({ data: rewindFixture() });
	});

	it("keeps the request alive when the dialog is closed and announces the result with a link instead of navigating", async () => {
		const host = await renderHost();
		const router = TestBed.inject(Router);
		const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
		const dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Close" })
		);
		await waitFor(() => expect(dialogNamed()).toBeNull());
		const rewind = rewindFixture();
		pendingGenerations()[0].flush({ data: rewind });

		expect(host.generated).toEqual([rewind]);
		expect(host.finishedInDialog).toEqual([]);
		expect(navigate).not.toHaveBeenCalled();
		expect(toast.success).toHaveBeenCalledWith(
			"Your 2026 Rewind is ready",
			{ action: { label: "View", run: expect.any(Function) } }
		);
		toast.success.mock.calls[0][1].action.run();
		expect(navigate).toHaveBeenCalledWith(["/user", "ada", "rewind", 2026]);
	});

	it("reopens in progress while a closed request is still running and never sends a second one", async () => {
		const host = await renderHost();
		let dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);
		await userEvent.click(
			within(dialog).getByRole("button", {
				name: "Close Generate your 2026 Rewind"
			})
		);
		await waitFor(() => expect(dialogNamed()).toBeNull());

		dialog = await openDialog();
		const busy = within(dialog).getByRole("button", { name: "Rewinding…" });
		await userEvent.click(busy);

		expect(busy).toBeDisabled();
		const requests = pendingGenerations();
		expect(requests).toHaveLength(1);
		requests[0].flush({ data: rewindFixture() });
		await waitFor(() => expect(dialogNamed()).toBeNull());
		expect(host.finishedInDialog).toHaveLength(1);
		expect(toast.success).not.toHaveBeenCalled();
	});

	it("sends the last language picked after quick changes", async () => {
		await renderHost();
		const dialog = await openDialog();
		const spanish = within(dialog).getByRole("radio", { name: "Español" });
		const english = within(dialog).getByRole("radio", { name: "English" });

		await userEvent.click(spanish);
		await userEvent.click(english);
		await userEvent.dblClick(spanish);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		const [request] = pendingGenerations();
		expect(request.request.body.language).toBe("es");
		request.flush({ data: rewindFixture({ language: "es" }) });
	});

	it("hides the private runs switch from a free user", async () => {
		await renderHost();
		const dialog = await openDialog();

		expect(
			within(dialog).queryByRole("switch", {
				name: "Include private runs"
			})
		).toBeNull();
		expect(within(dialog).queryByText(/private/i)).toBeNull();
	});

	it("keeps the DeepSeek notice behind the help button until a premium user opens it", async () => {
		isPremium.set(true);
		await renderHost();
		const dialog = await openDialog();
		const help = within(dialog).getByRole("button", {
			name: "Who writes the AI recap"
		});

		expect(help).toHaveAttribute("aria-expanded", "false");
		expect(within(dialog).queryByText(/written by DeepSeek/)).toBeNull();

		await userEvent.click(help);

		expect(help).toHaveAttribute("aria-expanded", "true");
		expect(
			within(dialog).getByText(/written by DeepSeek/)
		).toHaveTextContent("never your email or username");
		const policyLink = within(dialog).getByRole("link", {
			name: "How your data is used"
		});
		expect(policyLink).toHaveAttribute("href", "/privacy#sharing");
		expect(policyLink).toHaveAttribute("target", "_blank");
	});

	it("closes the DeepSeek notice on a second click and ends closed after a double click", async () => {
		isPremium.set(true);
		await renderHost();
		const dialog = await openDialog();
		const help = within(dialog).getByRole("button", {
			name: "Who writes the AI recap"
		});

		await userEvent.click(help);
		await userEvent.click(help);
		expect(help).toHaveAttribute("aria-expanded", "false");
		expect(within(dialog).queryByText(/written by DeepSeek/)).toBeNull();

		await userEvent.dblClick(help);
		expect(help).toHaveAttribute("aria-expanded", "false");
	});

	it("opens the DeepSeek notice from the keyboard", async () => {
		isPremium.set(true);
		await renderHost();
		const dialog = await openDialog();
		const help = within(dialog).getByRole("button", {
			name: "Who writes the AI recap"
		});

		help.focus();
		await userEvent.keyboard("{Enter}");

		expect(
			within(dialog).getByText(/written by DeepSeek/)
		).toBeInTheDocument();
	});

	it("starts with the DeepSeek notice closed every time the dialog opens", async () => {
		isPremium.set(true);
		await renderHost();
		let dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", {
				name: "Who writes the AI recap"
			})
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Cancel" })
		);

		dialog = await openDialog();

		expect(within(dialog).queryByText(/written by DeepSeek/)).toBeNull();
	});

	it("does not mention DeepSeek to a free user, whose Rewind has no AI recap", async () => {
		await renderHost();
		const dialog = await openDialog();

		expect(within(dialog).queryByText(/DeepSeek/)).toBeNull();
		expect(
			within(dialog).queryByRole("button", {
				name: "Who writes the AI recap"
			})
		).toBeNull();
		expect(
			within(dialog).queryByRole("link", {
				name: "How your data is used"
			})
		).toBeNull();
	});

	it("lets a premium user include private runs and warns that visitors read them", async () => {
		isPremium.set(true);
		await renderHost();
		const dialog = await openDialog();
		const toggle = within(dialog).getByRole("switch", {
			name: "Include private runs"
		});
		expect(toggle).toHaveAttribute("aria-checked", "false");

		await userEvent.click(toggle);

		expect(
			within(dialog).getByText(
				/anyone who can see your Rewind will read them/
			)
		).toBeInTheDocument();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);
		const [request] = pendingGenerations();
		expect(request.request.body.includePrivateRuns).toBe(true);
		request.flush({ data: rewindFixture() });
	});

	it("never sends private runs for a free user even if the previous Rewind had them", async () => {
		await renderHost(
			rewindFixture({
				ownerControls: {
					includesPrivateRuns: true,
					includesNotes: false,
					regenerationsLeft: 1,
					graceEndsAt: null,
					canRegenerate: true,
					regenerationBlockedBy: null,
					aiRecapState: "unavailable",
					periodOpen: true,
					periodStatus: "open",
					closesAt: "2027-01-31",
					frozenAt: null
				}
			})
		);
		const dialog = await openDialog("Regenerate your 2026 Rewind");
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Regenerate" })
		);

		const [request] = pendingGenerations();
		expect(request.request.body.includePrivateRuns).toBe(false);
		request.flush({ data: rewindFixture() });
	});

	it("hides the notes switch from a free user and never sends notes even if the previous Rewind used them", async () => {
		await renderHost(
			rewindFixture({
				ownerControls: {
					includesPrivateRuns: false,
					includesNotes: true,
					regenerationsLeft: 1,
					graceEndsAt: null,
					canRegenerate: true,
					regenerationBlockedBy: null,
					aiRecapState: "unavailable",
					periodOpen: true,
					periodStatus: "open",
					closesAt: "2027-01-31",
					frozenAt: null
				}
			})
		);
		const dialog = await openDialog("Regenerate your 2026 Rewind");

		expect(
			within(dialog).queryByRole("switch", { name: "Use my notes" })
		).toBeNull();
		expect(within(dialog).queryByText(/notes/i)).toBeNull();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Regenerate" })
		);

		const [request] = pendingGenerations();
		expect(request.request.body.includeNotes).toBe(false);
		request.flush({ data: rewindFixture() });
	});

	it("keeps the notes switch off by default for premium and explains how the recap uses them", async () => {
		isPremium.set(true);
		await renderHost();
		const dialog = await openDialog();
		const switches = within(dialog).getAllByRole("switch");
		const notes = within(dialog).getByRole("switch", {
			name: "Use my notes"
		});

		expect(switches.indexOf(notes)).toBe(
			switches.indexOf(
				within(dialog).getByRole("switch", {
					name: "Include private runs"
				})
			) + 1
		);
		expect(notes).toHaveAttribute("aria-checked", "false");
		expect(
			within(dialog).queryByText(/never quotes them word for word/)
		).toBeNull();

		await userEvent.click(notes);

		expect(notes).toHaveAttribute("aria-checked", "true");
		expect(
			within(dialog).getByText(
				"Your AI recap reads your notes to understand you as a player. Anyone who can see your Rewind will read the recap, so it never quotes them word for word or names people."
			)
		).toBeInTheDocument();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		const [request] = pendingGenerations();
		expect(request.request.body).toEqual({
			language: "en",
			includePrivateRuns: false,
			includeNotes: true,
			writeAiRecap: true,
			expectedGeneratedAt: null
		});
		request.flush({ data: rewindFixture() });
	});

	it("sends the notes choice left after toggling it on and off quickly", async () => {
		isPremium.set(true);
		await renderHost();
		const dialog = await openDialog();
		const notes = within(dialog).getByRole("switch", {
			name: "Use my notes"
		});

		await userEvent.click(notes);
		await userEvent.click(notes);
		await userEvent.click(notes);
		await userEvent.click(notes);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		const [request] = pendingGenerations();
		expect(request.request.body.includeNotes).toBe(false);
		request.flush({ data: rewindFixture() });
	});

	it("preloads the stored notes choice when regenerating and lets the owner turn it off", async () => {
		isPremium.set(true);
		await renderHost(
			rewindFixture({
				ownerControls: {
					includesPrivateRuns: false,
					includesNotes: true,
					regenerationsLeft: 1,
					graceEndsAt: null,
					canRegenerate: true,
					regenerationBlockedBy: null,
					aiRecapState: "ready",
					periodOpen: true,
					periodStatus: "open",
					closesAt: "2027-01-31",
					frozenAt: null
				}
			})
		);
		const dialog = await openDialog("Regenerate your 2026 Rewind");
		const notes = within(dialog).getByRole("switch", {
			name: "Use my notes"
		});

		expect(notes).toHaveAttribute("aria-checked", "true");
		expect(
			within(dialog).getByText(/never quotes them word for word/)
		).toBeInTheDocument();

		await userEvent.click(notes);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Regenerate" })
		);

		const [request] = pendingGenerations();
		expect(request.request.body).toEqual({
			language: "en",
			includePrivateRuns: false,
			includeNotes: false,
			writeAiRecap: true,
			expectedGeneratedAt: "2026-12-02T10:00:00.000Z"
		});
		request.flush({ data: rewindFixture() });
	});

	it("sends a single request with the notes on after a double click of Generate and locks the switch", async () => {
		isPremium.set(true);
		await renderHost();
		const dialog = await openDialog();
		const notes = within(dialog).getByRole("switch", {
			name: "Use my notes"
		});
		await userEvent.click(notes);
		const generate = within(dialog).getByRole("button", {
			name: "Generate"
		});

		await userEvent.dblClick(generate);
		await userEvent.click(notes);

		const requests = pendingGenerations();
		expect(requests).toHaveLength(1);
		expect(requests[0].request.body.includeNotes).toBe(true);
		expect(notes).toHaveAttribute("aria-checked", "true");
		requests[0].flush({ data: rewindFixture() });
	});

	it("regenerates with the current values, the regenerations left and the grace window", async () => {
		isPremium.set(true);
		await renderHost(
			rewindFixture({
				language: "es",
				aiRecap: {
					headline: "h",
					summary: "s",
					insights: [],
					funFact: "f",
					nextYearChallenge: "c"
				},
				ownerControls: {
					includesPrivateRuns: true,
					includesNotes: false,
					regenerationsLeft: 1,
					graceEndsAt: "2027-01-07",
					canRegenerate: true,
					regenerationBlockedBy: null,
					aiRecapState: "ready",
					periodOpen: true,
					periodStatus: "open",
					closesAt: "2027-01-31",
					frozenAt: null
				}
			})
		);
		const dialog = await openDialog("Regenerate your 2026 Rewind");

		expect(
			within(dialog).getByRole("radio", { name: "Español" })
		).toHaveAttribute("aria-checked", "true");
		expect(
			within(dialog).getByRole("switch", { name: "Include private runs" })
		).toHaveAttribute("aria-checked", "true");
		expect(
			within(dialog).getByText("1 AI generation left")
		).toBeInTheDocument();
		expect(
			within(dialog).getByText(
				"Extra AI generation available until Jan 7"
			)
		).toBeInTheDocument();
		expect(
			within(dialog).getByText(
				"Regenerating replaces your current Rewind and its AI recap."
			)
		).toBeInTheDocument();

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Regenerate" })
		);
		const [request] = pendingGenerations();
		expect(request.request.body).toEqual({
			language: "es",
			includePrivateRuns: true,
			includeNotes: false,
			writeAiRecap: true,
			expectedGeneratedAt: "2026-12-02T10:00:00.000Z"
		});
		request.flush({ data: rewindFixture() });
	});

	it("blocks Regenerate when no regeneration is left", async () => {
		await renderHost(
			rewindFixture({
				ownerControls: {
					includesPrivateRuns: false,
					includesNotes: false,
					regenerationsLeft: 0,
					graceEndsAt: null,
					canRegenerate: false,
					regenerationBlockedBy: "no-regenerations-left",
					aiRecapState: "unavailable",
					periodOpen: true,
					periodStatus: "open",
					closesAt: "2027-01-31",
					frozenAt: null
				}
			})
		);
		const dialog = await openDialog("Regenerate your 2026 Rewind");

		expect(
			within(dialog).getByText("No AI generations left")
		).toBeInTheDocument();
		const regenerate = within(dialog).getByRole("button", {
			name: "Regenerate"
		});
		expect(regenerate).toBeDisabled();
		await userEvent.click(regenerate);
		expect(pendingGenerations()).toHaveLength(0);
	});

	it("reloads the Rewind and switches to regeneration when another tab already generated it", async () => {
		const host = await renderHost();
		const dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		pendingGenerations()[0].flush(
			{ type: "REWIND_GENERATION_CONFLICT" },
			{ status: 409, statusText: "Conflict" }
		);
		const reloaded = rewindFixture({
			generatedAt: "2026-12-03T08:00:00.000Z"
		});
		httpTesting.expectOne(rewindUrl).flush({ data: reloaded });

		const updated = await screen.findByRole("dialog", {
			name: "Regenerate your 2026 Rewind"
		});
		expect(
			within(updated).getByText(/updated from another tab or device/)
		).toBeInTheDocument();
		expect(
			within(updated).getByRole("link", { name: "See your Rewind" })
		).toHaveAttribute("href", "/user/ada/rewind/2026");
		expect(host.generated).toEqual([reloaded]);
		expect(host.finishedInDialog).toEqual([]);

		await userEvent.click(
			within(updated).getByRole("button", { name: "Regenerate" })
		);
		const [retry] = pendingGenerations();
		expect(retry.request.body.expectedGeneratedAt).toBe(
			"2026-12-03T08:00:00.000Z"
		);
		retry.flush({ data: reloaded });
	});

	it("explains the regeneration limit and disables the action", async () => {
		await renderHost(rewindFixture());
		const dialog = await openDialog("Regenerate your 2026 Rewind");
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Regenerate" })
		);

		pendingGenerations()[0].flush(
			{ type: "REWIND_REGENERATION_LIMIT" },
			{ status: 409, statusText: "Conflict" }
		);
		httpTesting
			.expectOne(rewindUrl)
			.flush({ type: "INTERNAL" }, { status: 500, statusText: "Error" });

		expect(
			await within(dialog).findByText(
				"You've used every AI generation for 2026."
			)
		).toBeInTheDocument();
		expect(
			within(dialog).getByRole("button", { name: "Regenerate" })
		).toBeDisabled();
	});

	it.each([
		[
			409,
			"REWIND_PERIOD_CLOSED",
			"Rewind 2026 is closed. Your Rewinds stay as they were when it closed."
		],
		[
			403,
			"REWIND_YEAR_REQUIRES_PREMIUM",
			"Rewinds of previous years can only be generated with Premium."
		],
		[
			402,
			"REWIND_AI_RECAP_PREMIUM_REQUIRED",
			"Regenerating needs Premium or a Rewind gift. Your current Rewind stays as it is."
		]
	])(
		"blocks a regeneration refused with %s %s and reloads the owner controls",
		async (status, type, message) => {
			const host = await renderHost(rewindFixture());
			const dialog = await openDialog("Regenerate your 2026 Rewind");
			await userEvent.dblClick(
				within(dialog).getByRole("button", { name: "Regenerate" })
			);

			const requests = pendingGenerations();
			expect(requests).toHaveLength(1);
			requests[0].flush({ type }, { status, statusText: "err" });
			const reloaded = rewindFixture({
				ownerControls: {
					...rewindFixture().ownerControls!,
					canRegenerate: false,
					regenerationBlockedBy: "no-regenerations-left",
					periodOpen: type !== "REWIND_PERIOD_CLOSED",
					periodStatus:
						type === "REWIND_PERIOD_CLOSED" ? "closed" : "open"
				}
			});
			httpTesting.expectOne(rewindUrl).flush({ data: reloaded });

			expect(
				await within(dialog).findByText(message)
			).toBeInTheDocument();
			expect(
				within(dialog).getByRole("button", { name: "Regenerate" })
			).toBeDisabled();
			expect(host.generated).toEqual([reloaded]);
			expect(toast.error).not.toHaveBeenCalled();
		}
	);

	it("explains a closed period on a first generation without reloading a Rewind that does not exist", async () => {
		await renderHost();
		const dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		pendingGenerations()[0].flush(
			{ type: "REWIND_PERIOD_CLOSED" },
			{ status: 409, statusText: "Conflict" }
		);

		expect(
			await within(dialog).findByText(/Rewind 2026 is closed/)
		).toBeInTheDocument();
		expect(
			within(dialog).getByRole("button", { name: "Generate" })
		).toBeDisabled();
		httpTesting.expectNone(rewindUrl);
	});

	it.each([
		[403, "REWIND_YEAR_REQUIRES_PREMIUM"],
		[402, "REWIND_AI_RECAP_PREMIUM_REQUIRED"],
		[409, "REWIND_PERIOD_CLOSED"],
		[409, "REWIND_REGENERATION_LIMIT"],
		[429, "AUTH_RATE_LIMITED"]
	])(
		"does not toast Try again for a %s %s after the dialog was closed",
		async (status, type) => {
			await renderHost(rewindFixture());
			const dialog = await openDialog("Regenerate your 2026 Rewind");
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Regenerate" })
			);
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Close" })
			);

			pendingGenerations()[0].flush(
				{ type },
				{ status, statusText: "err" }
			);
			httpTesting
				.match(rewindUrl)
				.forEach(req => req.flush({ data: rewindFixture() }));

			expect(toast.error).not.toHaveBeenCalled();
		}
	);

	it("keeps the global conflict toast away from the open dialog, which explains the 409 itself", async () => {
		isPremium.set(true);
		await renderHost();
		const dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		const [request] = pendingGenerations();
		expect(request.request.context.get(SUPPRESS_CONFLICT_TOAST)).toBe(true);
		request.flush(
			{ type: "REWIND_REGENERATION_LIMIT", title: "No rolls left" },
			{ status: 409, statusText: "Conflict" }
		);

		expect(
			await within(dialog).findByText(/You've used every AI generation/)
		).toBeInTheDocument();
		expect(toast.warning).not.toHaveBeenCalled();
	});

	it("warns with the API reason when a 409 arrives after the dialog was closed", async () => {
		await renderHost(rewindFixture());
		const dialog = await openDialog("Regenerate your 2026 Rewind");
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Regenerate" })
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Close" })
		);

		pendingGenerations()[0].flush(
			{
				type: "REWIND_REGENERATION_LIMIT",
				title: "You've used every AI generation for this Rewind"
			},
			{ status: 409, statusText: "Conflict" }
		);
		httpTesting
			.match(rewindUrl)
			.forEach(req => req.flush({ data: rewindFixture() }));

		expect(toast.warning).toHaveBeenCalledExactlyOnceWith(
			"You've used every AI generation for this Rewind"
		);
		expect(toast.error).not.toHaveBeenCalled();
	});

	it.each([
		[
			"REWIND_AI_RECAP_DAILY_LIMIT",
			"You've reached the AI recap limit. Try again later."
		],
		["AUTH_RATE_LIMITED", "Too many attempts. Wait a moment and try again."]
	])(
		"explains a %s once, in the dialog while it is open and in a toast after closing it",
		async (type, message) => {
			isPremium.set(true);
			await renderHost();
			const dialog = await openDialog();
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Generate" })
			);
			const [request] = pendingGenerations();
			expect(request.request.context.get(SUPPRESS_RATE_LIMIT_TOAST)).toBe(
				true
			);
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Close" })
			);
			request.flush({ type }, { status: 429, statusText: "err" });

			expect(toast.warning).toHaveBeenCalledExactlyOnceWith(message);
			expect(toast.error).not.toHaveBeenCalled();
		}
	);

	it("toasts Try again when a closed dialog loses its connection", async () => {
		await renderHost(rewindFixture());
		const dialog = await openDialog("Regenerate your 2026 Rewind");
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Regenerate" })
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Close" })
		);

		pendingGenerations()[0].error(new ProgressEvent("error"));

		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't generate your 2026 Rewind. Try again."
		);
	});

	it("explains a year with nothing to rewind and disables the action", async () => {
		await renderHost();
		const dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		pendingGenerations()[0].flush(
			{ type: "REWIND_NOT_FOUND" },
			{ status: 404, statusText: "Not Found" }
		);

		expect(
			await within(dialog).findByText(/nothing to rewind for 2026/)
		).toBeInTheDocument();
		expect(
			within(dialog).getByRole("button", { name: "Generate" })
		).toBeDisabled();
	});

	it.each([
		[429, "Too many attempts. Wait a moment and try again."],
		[500, "We couldn't generate your Rewind. Try again."],
		[422, "Something in the request wasn't valid. Try again."]
	])(
		"shows the %s error and retries with Try again",
		async (status, message) => {
			const host = await renderHost();
			const dialog = await openDialog();
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Generate" })
			);

			pendingGenerations()[0].flush(
				{ type: "ANY" },
				{ status, statusText: "Error" }
			);

			expect(
				await within(dialog).findByText(message)
			).toBeInTheDocument();
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Try again" })
			);
			const rewind = rewindFixture();
			pendingGenerations()[0].flush({ data: rewind });
			await waitFor(() => expect(dialogNamed()).toBeNull());
			expect(host.finishedInDialog).toEqual([rewind]);
		}
	);

	it("survives a network error and generates on retry", async () => {
		const host = await renderHost();
		const dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);

		pendingGenerations()[0].error(new ProgressEvent("error"));

		expect(
			await within(dialog).findByText(/seem to be offline/)
		).toBeInTheDocument();
		await userEvent.dblClick(
			within(dialog).getByRole("button", { name: "Try again" })
		);
		const requests = pendingGenerations();
		expect(requests).toHaveLength(1);
		requests[0].flush({ data: rewindFixture() });
		await waitFor(() => expect(host.finishedInDialog).toHaveLength(1));
	});

	it("shows an error toast when the request fails after the dialog was closed", async () => {
		await renderHost();
		const dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Close" })
		);

		pendingGenerations()[0].flush(
			{ type: "INTERNAL" },
			{ status: 500, statusText: "Error" }
		);

		expect(toast.error).toHaveBeenCalledWith(
			"Couldn't generate your 2026 Rewind. Try again."
		);
		expect(toast.success).not.toHaveBeenCalled();
	});

	it("clears a previous error when the dialog is opened again", async () => {
		await renderHost();
		let dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Generate" })
		);
		pendingGenerations()[0].flush(
			{ type: "INTERNAL" },
			{ status: 500, statusText: "Error" }
		);
		await within(dialog).findByText(/couldn't generate/);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Cancel" })
		);
		await waitFor(() => expect(dialogNamed()).toBeNull());

		dialog = await openDialog();

		expect(within(dialog).queryByText(/couldn't generate/)).toBeNull();
		expect(
			within(dialog).getByRole("button", { name: "Generate" })
		).toBeEnabled();
	});
	describe("premium zone", () => {
		it("frames the AI recap options in gold with access, and survives a double click on the switches", async () => {
			isPremium.set(true);
			await renderHost();
			const dialog = await openDialog();

			const zone = within(dialog).getByRole("region", {
				name: "AI recap"
			});
			expect(zone).toHaveAttribute("data-premium-zone");
			expect(zone.className).toContain("border-premium/30");
			const privateRuns = within(zone).getByRole("switch", {
				name: "Include private runs"
			});
			const notes = within(zone).getByRole("switch", {
				name: "Use my notes"
			});
			await userEvent.dblClick(privateRuns);
			await userEvent.dblClick(notes);
			expect(privateRuns).toHaveAttribute("aria-checked", "false");
			expect(notes).toHaveAttribute("aria-checked", "false");
			expect(
				within(zone).queryByRole("radio", { name: "English" })
			).toBeNull();
		});

		it("shows no premium zone or AI recap options without access", async () => {
			await renderHost();
			const dialog = await openDialog();

			expect(dialog.querySelector("[data-premium-zone]")).toBeNull();
			expect(
				within(dialog).queryByRole("switch", {
					name: "Include private runs"
				})
			).toBeNull();
			expect(within(dialog).queryByText("AI recap")).toBeNull();
		});
	});

	describe("Write my AI recap switch", () => {
		function writeSwitch(dialog: HTMLElement) {
			return within(dialog).queryByRole("switch", {
				name: "Write my AI recap"
			});
		}

		it("is on by default for premium on a first generation and sends writeAiRecap true", async () => {
			isPremium.set(true);
			await renderHost();
			const dialog = await openDialog();

			expect(writeSwitch(dialog)).toHaveAttribute("aria-checked", "true");
			expect(
				within(dialog).getByRole("switch", { name: "Use my notes" })
			).toBeInTheDocument();
			expect(
				within(dialog).getByRole("button", {
					name: "Who writes the AI recap"
				})
			).toBeInTheDocument();
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Generate" })
			);

			const [request] = pendingGenerations();
			expect(request.request.body.writeAiRecap).toBe(true);
			request.flush({ data: rewindFixture() });
		});

		it("hides the DeepSeek help and the notes switch and sends no AI recap when turned off", async () => {
			isPremium.set(true);
			await renderHost();
			const dialog = await openDialog();
			await userEvent.click(
				within(dialog).getByRole("switch", { name: "Use my notes" })
			);
			await userEvent.click(
				within(dialog).getByRole("switch", {
					name: "Include private runs"
				})
			);

			await userEvent.click(writeSwitch(dialog) as HTMLElement);

			expect(writeSwitch(dialog)).toHaveAttribute(
				"aria-checked",
				"false"
			);
			expect(
				within(dialog).queryByRole("switch", { name: "Use my notes" })
			).toBeNull();
			expect(
				within(dialog).queryByRole("button", {
					name: "Who writes the AI recap"
				})
			).toBeNull();
			expect(within(dialog).queryByText(/DeepSeek/)).toBeNull();
			expect(
				within(dialog).getByRole("switch", {
					name: "Include private runs"
				})
			).toHaveAttribute("aria-checked", "true");
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Generate" })
			);

			const [request] = pendingGenerations();
			expect(request.request.body).toEqual({
				language: "en",
				includePrivateRuns: true,
				includeNotes: false,
				writeAiRecap: false,
				expectedGeneratedAt: null
			});
			request.flush({ data: rewindFixture() });
		});

		it("closes an open DeepSeek notice when the switch is turned off", async () => {
			isPremium.set(true);
			await renderHost();
			const dialog = await openDialog();
			await userEvent.click(
				within(dialog).getByRole("button", {
					name: "Who writes the AI recap"
				})
			);
			expect(
				within(dialog).getByText(/written by DeepSeek/)
			).toBeInTheDocument();

			await userEvent.click(writeSwitch(dialog) as HTMLElement);

			expect(
				within(dialog).queryByText(/written by DeepSeek/)
			).toBeNull();
		});

		it("is not shown when regenerating, which always writes the AI recap", async () => {
			isPremium.set(true);
			await renderHost(rewindFixture());
			const dialog = await openDialog("Regenerate your 2026 Rewind");

			expect(writeSwitch(dialog)).toBeNull();
			expect(
				within(dialog).getByRole("button", {
					name: "Who writes the AI recap"
				})
			).toBeInTheDocument();
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Regenerate" })
			);

			const [request] = pendingGenerations();
			expect(request.request.body.writeAiRecap).toBe(true);
			request.flush({ data: rewindFixture() });
		});

		it("is not shown without premium access and sends writeAiRecap false", async () => {
			await renderHost();
			const dialog = await openDialog();

			expect(writeSwitch(dialog)).toBeNull();
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Generate" })
			);

			const [request] = pendingGenerations();
			expect(request.request.body.writeAiRecap).toBe(false);
			request.flush({ data: rewindFixture() });
		});
	});

	describe("no AI generations left on a first generation", () => {
		const outOfGenerationsReason =
			"No AI generations left for 2026. You can still generate your Rewind, and your premium stats are added either way.";

		function writeSwitchOf(dialog: HTMLElement) {
			return within(dialog).getByRole("switch", {
				name: "Write my AI recap"
			});
		}

		it("turns Write my AI recap off and locks it with the reason, and generates without it", async () => {
			isPremium.set(true);
			canWriteAiRecap.set(false);
			await renderHost();
			const dialog = await openDialog();
			const writeSwitch = writeSwitchOf(dialog);

			expect(writeSwitch).toHaveAttribute("aria-checked", "false");
			expect(writeSwitch).toBeDisabled();
			expect(
				within(dialog).getByText(outOfGenerationsReason)
			).toBeInTheDocument();
			await userEvent.dblClick(writeSwitch);
			expect(writeSwitch).toHaveAttribute("aria-checked", "false");
			expect(
				within(dialog).queryByRole("switch", { name: "Use my notes" })
			).toBeNull();
			expect(
				within(dialog).queryByRole("button", {
					name: "Who writes the AI recap"
				})
			).toBeNull();
			expect(
				within(dialog).getByRole("switch", {
					name: "Include private runs"
				})
			).toBeEnabled();
			await userEvent.dblClick(
				within(dialog).getByRole("button", { name: "Generate" })
			);

			const requests = pendingGenerations();
			expect(requests).toHaveLength(1);
			expect(requests[0].request.body.writeAiRecap).toBe(false);
			expect(requests[0].request.body.includeNotes).toBe(false);
			requests[0].flush({ data: rewindFixture() });
		});

		it("turns the AI recap off when the API answers the limit to stale data and lets the owner generate without it", async () => {
			isPremium.set(true);
			const host = await renderHost();
			const dialog = await openDialog();
			await userEvent.click(
				within(dialog).getByRole("switch", { name: "Use my notes" })
			);
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Generate" })
			);

			pendingGenerations()[0].flush(
				{ type: "REWIND_REGENERATION_LIMIT" },
				{ status: 409, statusText: "Conflict" }
			);

			expect(
				await within(dialog).findByText(
					"You've used every AI generation for 2026. We turned off the AI recap so you can generate your Rewind without it."
				)
			).toBeInTheDocument();
			expect(writeSwitchOf(dialog)).toHaveAttribute(
				"aria-checked",
				"false"
			);
			expect(writeSwitchOf(dialog)).toBeDisabled();
			const generate = within(dialog).getByRole("button", {
				name: "Generate"
			});
			expect(generate).toBeEnabled();
			await userEvent.tripleClick(generate);

			const requests = pendingGenerations();
			expect(requests).toHaveLength(1);
			expect(requests[0].request.body.writeAiRecap).toBe(false);
			expect(requests[0].request.body.includeNotes).toBe(false);
			const rewind = rewindFixture();
			requests[0].flush({ data: rewind });
			await waitFor(() => expect(dialogNamed()).toBeNull());
			expect(host.finishedInDialog).toEqual([rewind]);
		});

		it("turns the switch back on when the year gets AI generations again", async () => {
			isPremium.set(true);
			canWriteAiRecap.set(false);
			await renderHost();
			const dialog = await openDialog();
			expect(writeSwitchOf(dialog)).toBeDisabled();

			canWriteAiRecap.set(true);
			await waitFor(() => expect(writeSwitchOf(dialog)).toBeEnabled());

			expect(writeSwitchOf(dialog)).toHaveAttribute(
				"aria-checked",
				"true"
			);
			expect(
				within(dialog).queryByText(outOfGenerationsReason)
			).toBeNull();
		});
	});

	describe("daily AI recap limit", () => {
		const regenerationLimitText = "You've reached the AI recap limit.";
		const firstGenerationHint =
			"Turn off the AI recap to generate your Rewind now, or try again";

		function dailyLimitAt(retryAt?: unknown) {
			return { type: "REWIND_AI_RECAP_DAILY_LIMIT", retryAt };
		}

		function atLocal(
			dayOffset: number,
			hours: number,
			minutes: number,
			base = new Date(2026, 11, 18, 10, 0)
		) {
			return new Date(
				base.getFullYear(),
				base.getMonth(),
				base.getDate() + dayOffset,
				hours,
				minutes
			).toISOString();
		}

		async function failRegeneration(body: Record<string, unknown>) {
			isPremium.set(true);
			const host = await renderHost(rewindFixture());
			const dialog = await openDialog("Regenerate your 2026 Rewind");
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Regenerate" })
			);
			pendingGenerations()[0].flush(body, {
				status: 429,
				statusText: "Too Many Requests"
			});
			return { host, dialog };
		}

		async function failFirstGeneration(body: Record<string, unknown>) {
			isPremium.set(true);
			const host = await renderHost();
			const dialog = await openDialog();
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Generate" })
			);
			pendingGenerations()[0].flush(body, {
				status: 429,
				statusText: "Too Many Requests"
			});
			return { host, dialog };
		}

		beforeEach(() => {
			vi.useFakeTimers({
				toFake: ["Date"],
				now: new Date(2026, 11, 18, 10, 0)
			});
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it("tells a first generation to turn the AI recap off and then generates without it", async () => {
			const { host, dialog } = await failFirstGeneration(
				dailyLimitAt(atLocal(0, 13, 38))
			);

			expect(
				await within(dialog).findByText(
					`${regenerationLimitText} ${firstGenerationHint} today at 13:38.`
				)
			).toBeInTheDocument();
			await userEvent.click(writeSwitchOf(dialog));
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Generate" })
			);
			const [request] = pendingGenerations();
			expect(request.request.body.writeAiRecap).toBe(false);
			const rewind = rewindFixture();
			request.flush({ data: rewind });
			await waitFor(() => expect(dialogNamed()).toBeNull());
			expect(host.finishedInDialog).toEqual([rewind]);
		});

		it("tells a regeneration the time it can try again today", async () => {
			const { dialog } = await failRegeneration(
				dailyLimitAt(atLocal(0, 13, 38))
			);

			expect(
				await within(dialog).findByText(
					"You've reached the AI recap limit. Try again today at 13:38."
				)
			).toBeInTheDocument();
			expect(
				within(dialog).queryByText(/Turn off the AI recap/)
			).toBeNull();
		});

		it("rounds the shown time up so retrying at it is accepted, even across midnight", async () => {
			const { dialog } = await failRegeneration(
				dailyLimitAt(new Date(2026, 11, 18, 23, 59, 30).toISOString())
			);

			expect(
				await within(dialog).findByText(
					"You've reached the AI recap limit. Try again tomorrow at 00:00."
				)
			).toBeInTheDocument();
		});

		it("rounds seconds up to the next minute", async () => {
			const { dialog } = await failRegeneration(
				dailyLimitAt(new Date(2026, 11, 18, 13, 38, 53).toISOString())
			);

			expect(
				await within(dialog).findByText(
					"You've reached the AI recap limit. Try again today at 13:39."
				)
			).toBeInTheDocument();
		});

		it("says tomorrow when the quota frees up on the next calendar day", async () => {
			const { dialog } = await failRegeneration(
				dailyLimitAt(atLocal(1, 9, 5))
			);

			expect(
				await within(dialog).findByText(
					"You've reached the AI recap limit. Try again tomorrow at 09:05."
				)
			).toBeInTheDocument();
		});

		it("says tomorrow for a release just after midnight even if it is under 24 hours away", async () => {
			vi.setSystemTime(new Date(2026, 11, 18, 23, 50));
			const { dialog } = await failRegeneration(
				dailyLimitAt(new Date(2026, 11, 19, 0, 10).toISOString())
			);

			expect(
				await within(dialog).findByText(
					"You've reached the AI recap limit. Try again tomorrow at 00:10."
				)
			).toBeInTheDocument();
		});

		it("says today for a release just before midnight", async () => {
			const { dialog } = await failRegeneration(
				dailyLimitAt(new Date(2026, 11, 18, 23, 59).toISOString())
			);

			expect(
				await within(dialog).findByText(
					"You've reached the AI recap limit. Try again today at 23:59."
				)
			).toBeInTheDocument();
		});

		it("keeps the calendar day across a month and year boundary", async () => {
			vi.setSystemTime(new Date(2026, 11, 31, 22, 0));
			const { dialog } = await failRegeneration(
				dailyLimitAt(new Date(2027, 0, 1, 1, 15).toISOString())
			);

			expect(
				await within(dialog).findByText(
					"You've reached the AI recap limit. Try again tomorrow at 01:15."
				)
			).toBeInTheDocument();
		});

		it.each([
			["is missing", undefined],
			["is null", null],
			["is not a date", "soon"],
			["is an impossible date", "2026-13-45T99:99:00Z"],
			["is a number", 1766063880000],
			["is an object", { at: "2026-12-18T13:38:00Z" }],
			["is a year only", "2026"],
			["is empty", ""]
		])(
			"says to try again later when retryAt %s",
			async (_name, retryAt) => {
				const { dialog } = await failRegeneration(
					dailyLimitAt(retryAt)
				);

				expect(
					await within(dialog).findByText(
						"You've reached the AI recap limit. Try again later."
					)
				).toBeInTheDocument();
			}
		);

		it("says to try again later on a first generation without retryAt", async () => {
			const { dialog } = await failFirstGeneration({
				type: "REWIND_AI_RECAP_DAILY_LIMIT"
			});

			expect(
				await within(dialog).findByText(
					`${regenerationLimitText} ${firstGenerationHint} later.`
				)
			).toBeInTheDocument();
		});

		it("says to try again now when retryAt is already in the past", async () => {
			const { dialog } = await failRegeneration(
				dailyLimitAt(atLocal(0, 9, 0))
			);

			expect(
				await within(dialog).findByText(
					"You've reached the AI recap limit. Try again now."
				)
			).toBeInTheDocument();
		});

		it("says to try again now on a first generation when retryAt has passed", async () => {
			const { dialog } = await failFirstGeneration(
				dailyLimitAt(atLocal(-1, 23, 0))
			);

			expect(
				await within(dialog).findByText(
					`${regenerationLimitText} ${firstGenerationHint} now.`
				)
			).toBeInTheDocument();
		});

		it("replaces the time with the one from a second attempt after a double click", async () => {
			const { dialog } = await failRegeneration(
				dailyLimitAt(atLocal(0, 13, 38))
			);
			await within(dialog).findByText(/today at 13:38/);

			const retry = within(dialog).getByRole("button", {
				name: "Regenerate"
			});
			await userEvent.dblClick(retry);
			const attempts = pendingGenerations();
			expect(attempts).toHaveLength(1);
			expect(within(dialog).queryByText(/13:38/)).toBeNull();
			attempts[0].flush(dailyLimitAt(atLocal(0, 15, 12)), {
				status: 429,
				statusText: "Too Many Requests"
			});

			expect(
				await within(dialog).findByText(
					"You've reached the AI recap limit. Try again today at 15:12."
				)
			).toBeInTheDocument();
			expect(within(dialog).queryByText(/13:38/)).toBeNull();
		});

		it("drops the time while a new attempt is pending and when it fails with another error", async () => {
			const { dialog } = await failRegeneration(
				dailyLimitAt(atLocal(0, 13, 38))
			);
			await within(dialog).findByText(/13:38/);

			await userEvent.click(
				within(dialog).getByRole("button", { name: "Regenerate" })
			);
			expect(within(dialog).queryByText(/13:38/)).toBeNull();
			pendingGenerations()[0].flush(
				{ type: "SOMETHING_ELSE" },
				{ status: 500, statusText: "Server Error" }
			);

			expect(
				await within(dialog).findByText(
					"We couldn't generate your Rewind. Try again."
				)
			).toBeInTheDocument();
			expect(within(dialog).queryByText(/13:38/)).toBeNull();
		});

		it("does not show an old time after closing and reopening the dialog", async () => {
			const { dialog } = await failRegeneration(
				dailyLimitAt(atLocal(0, 13, 38))
			);
			await within(dialog).findByText(/13:38/);

			await userEvent.click(
				within(dialog).getByRole("button", {
					name: "Close Regenerate your 2026 Rewind"
				})
			);
			await waitFor(() =>
				expect(dialogNamed("Regenerate your 2026 Rewind")).toBeNull()
			);
			const reopened = await openDialog("Regenerate your 2026 Rewind");

			expect(within(reopened).queryByText(/13:38/)).toBeNull();
			expect(within(reopened).queryByText(/AI recap limit/)).toBeNull();
		});

		it("does not show an old time after switching to another year", async () => {
			const { host, dialog } = await failRegeneration(
				dailyLimitAt(atLocal(0, 13, 38))
			);
			await within(dialog).findByText(/13:38/);

			host.year.set(2025);

			await waitFor(() =>
				expect(within(dialog).queryByText(/13:38/)).toBeNull()
			);
			expect(within(dialog).queryByText(/AI recap limit/)).toBeNull();
		});

		it("ignores a late limit response that arrives after the year changed", async () => {
			isPremium.set(true);
			const host = await renderHost(rewindFixture());
			const dialog = await openDialog("Regenerate your 2026 Rewind");
			await userEvent.click(
				within(dialog).getByRole("button", { name: "Regenerate" })
			);
			const [stale] = pendingGenerations();

			host.year.set(2025);
			stale.flush(dailyLimitAt(atLocal(0, 13, 38)), {
				status: 429,
				statusText: "Too Many Requests"
			});

			await waitFor(() => expect(screen.queryByText(/13:38/)).toBeNull());
			expect(screen.queryByText(/AI recap limit/)).toBeNull();
		});

		function writeSwitchOf(dialog: HTMLElement) {
			return within(dialog).getByRole("switch", {
				name: "Write my AI recap"
			});
		}
	});
});
