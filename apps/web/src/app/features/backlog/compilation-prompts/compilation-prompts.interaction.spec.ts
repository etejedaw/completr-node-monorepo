import "@testing-library/jest-dom/vitest";

import { provideHttpClient, withInterceptors } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import {
	ApplicationRef,
	ChangeDetectionStrategy,
	Component,
	signal
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { render, screen, waitFor, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../environments/environment";
import { errorInterceptor } from "../../../core/interceptors/error.interceptor";
import { type BacklogEntry, type Game } from "../../../core/models";
import { AuthService } from "../../../core/services/auth";
import { InterruptionsService } from "../../../core/services/interruptions";
import { UiDialog, UiToastContainer } from "../../../shared/ui";
import {
	type CompilationFinishPrompt,
	type CompilationPrompt
} from "../backlog.model";
import { CompilationPromptActions } from "./compilation-prompt-actions";
import { CompilationPrompts } from "./compilation-prompts";

@Component({
	selector: "app-prompts-host",
	imports: [UiDialog, UiToastContainer],
	template: `
		<ui-toast-container />
		@if (otherDialogOpen()) {
			<ui-dialog heading="Other dialog" (closed)="closeOther()" />
		}
	`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class PromptsHost {
	readonly otherDialogOpen = signal(false);

	closeOther() {
		this.otherDialogOpen.set(false);
	}
}

const api = environment.apiUrl;
const QUIET_MS = 400;

function gameRef(id: string, title: string) {
	return {
		id,
		code: id,
		title,
		coverUrl: null,
		backgroundUrl: null
	};
}

const compilation = gameRef("trilogy", "Mass Effect Legendary Edition");
const platform = { id: "p2", name: "PlayStation 5" };

const nextPrompt: CompilationPrompt = {
	type: "next",
	compilation,
	game: gameRef("me2", "Mass Effect 2"),
	platform
};

const finishPrompt: CompilationPrompt = {
	type: "finish",
	compilation,
	platform,
	totalHours: 55.5,
	startedAt: "2026-01-01",
	finishedAt: "2026-03-05",
	isPublic: true,
	parts: [
		{
			game: gameRef("me1", "Mass Effect"),
			startedAt: "2026-01-01",
			finishedAt: "2026-02-03",
			realDuration: 25.5
		},
		{
			game: gameRef("me2", "Mass Effect 2"),
			startedAt: null,
			finishedAt: "2026-03-05",
			realDuration: 30
		},
		{
			game: gameRef("me3", "Mass Effect 3"),
			startedAt: null,
			finishedAt: null,
			realDuration: null
		}
	]
};

const nextGame = {
	id: "me2",
	code: "me2",
	title: "Mass Effect 2",
	isDlc: false,
	platforms: [
		{ id: "p1", name: "PC", code: "pc", abbreviation: "PC" },
		{ id: "p2", name: "PlayStation 5", code: "ps5", abbreviation: "PS5" }
	],
	genres: [],
	scores: [],
	times: [],
	dlcs: [],
	parentGame: null,
	externalLinks: []
} as unknown as Game;

function run(overrides: Partial<BacklogEntry> = {}): BacklogEntry {
	return {
		id: "b1",
		status: "completed",
		isPublic: true,
		game: { id: "me1", code: "me1", title: "Mass Effect", isDlc: false },
		platform: { id: "p2", abbreviation: "PS5" },
		compilationGame: { id: "trilogy", code: "trilogy", title: "Trilogy" },
		...overrides
	};
}

describe("CompilationPrompts", () => {
	let httpTesting: HttpTestingController;
	let host: PromptsHost;
	let prompts: CompilationPrompts;
	let auth: AuthService;
	let changes: number;
	let detectChanges: () => void;

	async function renderHost(compilationPromptsEnabled?: boolean) {
		const { fixture } = await render(PromptsHost, {
			providers: [
				provideHttpClient(withInterceptors([errorInterceptor])),
				provideHttpClientTesting()
			],
			routes: []
		});
		TestBed.inject(ApplicationRef).components.push(fixture.componentRef);
		host = fixture.componentInstance;
		detectChanges = () => fixture.detectChanges();
		httpTesting = TestBed.inject(HttpTestingController);
		auth = TestBed.inject(AuthService);
		auth.loadUser().subscribe();
		httpTesting.expectOne(`${api}/users/me`).flush({
			data: { user: { id: "u1", compilationPromptsEnabled } }
		});
		prompts = TestBed.inject(CompilationPrompts);
		changes = 0;
		TestBed.inject(CompilationPromptActions).libraryChanged.subscribe(
			() => changes++
		);
	}

	function promptUrl(id = "b1") {
		return `${api}/users/me/backlog/${id}/compilation-prompt`;
	}

	async function request(method: string, url: string): Promise<TestRequest> {
		let found: TestRequest | undefined;
		await waitFor(() => {
			found = httpTesting.match(
				req => req.method === method && req.url === url
			)[0];
			expect(found).toBeDefined();
		});
		return found!;
	}

	async function offer(prompt: CompilationPrompt, id = "b1") {
		prompts.runSaved({ run: run({ id }), previousStatus: "playing" });
		(await request("GET", promptUrl(id))).flush({ data: { prompt } });
	}

	const nextDialog = () =>
		screen.findByRole("dialog", { name: "Ready for the next game?" });
	const finishDialog = () =>
		screen.findByRole("dialog", { name: "You finished every game" });
	const button = (dialog: HTMLElement, name: string) =>
		within(dialog).getByRole("button", { name });
	const quietTime = () =>
		new Promise(resolve => setTimeout(resolve, QUIET_MS));

	beforeEach(() => {
		localStorage.clear();
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => ({
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn()
			}))
		);
		vi.stubGlobal(
			"ResizeObserver",
			class {
				observe = vi.fn();
				unobserve = vi.fn();
				disconnect = vi.fn();
			}
		);
	});

	afterEach(() => vi.unstubAllGlobals());

	it.each([
		["the run is standalone", run({ compilationGame: null }), "playing"],
		["the run is not completed", run({ status: "abandoned" }), "playing"],
		["the run was already completed", run(), "completed"],
		["the run is a summary", run({ isCompilationSummary: true }), "playing"]
	])("never asks when %s", async (_, saved, previousStatus) => {
		await renderHost();

		prompts.runSaved({ run: saved, previousStatus });
		await quietTime();

		httpTesting.expectNone(promptUrl());
	});

	it("never asks when the preference is off", async () => {
		await renderHost(false);

		prompts.runSaved({ run: run(), previousStatus: "playing" });
		await quietTime();

		httpTesting.expectNone(promptUrl());
	});

	it.each([409, 422, 429, 500, 404])(
		"stays silent when the check fails with %i and still offers the next run",
		async status => {
			await renderHost();
			prompts.runSaved({ run: run(), previousStatus: "playing" });

			(await request("GET", promptUrl())).flush(
				{ title: "Broken", detail: "Broken" },
				{ status, statusText: "Failed" }
			);
			await quietTime();

			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
			expect(screen.queryByText("Broken")).not.toBeInTheDocument();
			await offer(nextPrompt, "b2");
			expect(await nextDialog()).toBeInTheDocument();
		}
	);

	it("waits for the open dialog to close, also when it opens during the check", async () => {
		await renderHost();
		host.otherDialogOpen.set(true);
		detectChanges();
		prompts.runSaved({ run: run(), previousStatus: "playing" });
		await quietTime();
		httpTesting.expectNone(promptUrl());

		host.otherDialogOpen.set(false);
		detectChanges();
		const slowCheck = await request("GET", promptUrl());
		host.otherDialogOpen.set(true);
		detectChanges();
		slowCheck.flush({ data: { prompt: nextPrompt } });
		await quietTime();
		expect(
			screen.queryByRole("dialog", { name: "Ready for the next game?" })
		).not.toBeInTheDocument();

		host.otherDialogOpen.set(false);
		detectChanges();
		(await request("GET", promptUrl())).flush({
			data: { prompt: nextPrompt }
		});
		expect(await nextDialog()).toBeInTheDocument();
	});

	it("waits until the review is written when one follows", async () => {
		await renderHost();
		prompts.runSaved({
			run: run(),
			previousStatus: "playing",
			reviewFollows: true
		});
		await quietTime();
		const release = TestBed.inject(InterruptionsService).hold();
		await quietTime();
		httpTesting.expectNone(promptUrl());

		release();

		expect(await request("GET", promptUrl())).toBeDefined();
	});

	it("shows one prompt at a time when two runs are completed in a row", async () => {
		await renderHost();
		prompts.runSaved({ run: run(), previousStatus: "playing" });
		prompts.runSaved({
			run: run({ id: "b2" }),
			previousStatus: "playing"
		});
		(await request("GET", promptUrl())).flush({
			data: { prompt: nextPrompt }
		});
		const first = await nextDialog();
		await quietTime();
		httpTesting.expectNone(promptUrl("b2"));

		await userEvent.click(button(first, "Not now"));

		(await request("GET", promptUrl("b2"))).flush({
			data: { prompt: finishPrompt }
		});
		expect(await finishDialog()).toBeInTheDocument();
	});

	it("opens the run form with game, compilation and platform chosen", async () => {
		await renderHost();
		await offer(nextPrompt);
		const dialog = await nextDialog();

		await userEvent.dblClick(button(dialog, "Add to My Games"));
		const loads = httpTesting.match(`${api}/games/me2`);
		expect(loads).toHaveLength(1);
		loads[0].flush({ data: { game: nextGame } });

		const form = await screen.findByRole("dialog", {
			name: "Add to My Games"
		});
		expect(within(form).getByText(compilation.title)).toBeInTheDocument();
		expect(within(form).getByLabelText("Platform")).toHaveAccessibleName(
			"Platform: PlayStation 5"
		);
		httpTesting.match(() => true);
	});

	it("keeps the offer open with focus when the next game cannot be loaded", async () => {
		await renderHost();
		await offer(nextPrompt);
		const dialog = await nextDialog();

		await userEvent.click(button(dialog, "Add to My Games"));
		httpTesting
			.expectOne(`${api}/games/me2`)
			.flush(null, { status: 500, statusText: "Failed" });

		expect(await within(dialog).findByRole("alert")).toHaveTextContent(
			"Couldn't load this game"
		);
		await waitFor(() =>
			expect(button(dialog, "Add to My Games")).toHaveFocus()
		);
	});

	it("lists every part and creates the summary once on a double click", async () => {
		await renderHost();
		await offer(finishPrompt);
		const dialog = await finishDialog();
		const parts = within(dialog).getAllByRole("listitem");
		expect(parts).toHaveLength(3);
		expect(parts[0]).toHaveTextContent("Finished Feb 3, 2026");
		expect(parts[0]).toHaveTextContent("25.5h");
		expect(parts[2]).toHaveTextContent("No finish date");
		expect(parts[2]).toHaveTextContent("No hours");
		expect(dialog).toHaveTextContent("55.5h");
		expect(dialog).toHaveTextContent(
			/doesn't add\s+games or hours to your stats/
		);

		await userEvent.dblClick(button(dialog, "Add summary"));
		const creations = httpTesting.match(
			`${api}/users/me/backlog/b1/compilation-summary`
		);
		expect(creations).toHaveLength(1);
		creations[0].flush({ data: { backlog: run({ id: "s1" }) } });

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		);
		expect(changes).toBe(1);
		expect(
			await screen.findByText(/is in My Games as a finished compilation/)
		).toBeInTheDocument();
	});

	it("explains a 409 without the generic toast and stops offering to add it", async () => {
		await renderHost();
		await offer(finishPrompt);
		const dialog = await finishDialog();

		await userEvent.click(button(dialog, "Add summary"));
		httpTesting
			.expectOne(`${api}/users/me/backlog/b1/compilation-summary`)
			.flush(
				{
					type: "COMPILATION_SUMMARY_NOT_AVAILABLE",
					title: "Raw server title"
				},
				{ status: 409, statusText: "Conflict" }
			);

		expect(await within(dialog).findByRole("alert")).toHaveTextContent(
			"can't be added anymore"
		);
		expect(screen.queryByText("Raw server title")).not.toBeInTheDocument();
		expect(
			within(dialog).queryByRole("button", { name: "Add summary" })
		).not.toBeInTheDocument();
		await waitFor(() => expect(button(dialog, "Got it")).toHaveFocus());
		expect(changes).toBe(1);
	});

	it("lets the user retry after a server failure", async () => {
		await renderHost();
		await offer(finishPrompt);
		const dialog = await finishDialog();
		const url = `${api}/users/me/backlog/b1/compilation-summary`;

		await userEvent.click(button(dialog, "Add summary"));
		httpTesting
			.expectOne(url)
			.flush(null, { status: 500, statusText: "Failed" });
		await within(dialog).findByRole("alert");
		await userEvent.click(button(dialog, "Add summary"));
		httpTesting.expectOne(url).flush({ data: { backlog: run() } });

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		);
	});

	it("turns the prompts off for good, also for a run already waiting", async () => {
		await renderHost();
		await offer(nextPrompt);
		const dialog = await nextDialog();
		prompts.runSaved({
			run: run({ id: "b2" }),
			previousStatus: "playing"
		});

		await userEvent.dblClick(button(dialog, "Don't ask again"));
		const saves = httpTesting.match(`${api}/users/me`);
		expect(saves).toHaveLength(1);
		expect(saves[0].request.body).toEqual({
			compilationPromptsEnabled: false
		});
		saves[0].flush({
			data: { user: { id: "u1", compilationPromptsEnabled: false } }
		});

		expect(
			await screen.findByText(/turn them back on in Settings/)
		).toBeInTheDocument();
		await quietTime();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		httpTesting.expectNone(promptUrl("b2"));
	});

	it("closes with Escape without saving anything", async () => {
		await renderHost();
		await offer(finishPrompt);
		const dialog = await finishDialog();
		button(dialog, "Add summary").focus();

		await userEvent.keyboard("{Escape}");

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
		);
		expect(changes).toBe(0);
		httpTesting.verify();
	});

	it("shows the summary on request with suggestions off, without the opt-out", async () => {
		await renderHost(false);
		prompts.finishRequested("b1", finishPrompt as CompilationFinishPrompt);

		const dialog = await finishDialog();
		expect(
			within(dialog).queryByRole("button", { name: "Don't ask again" })
		).not.toBeInTheDocument();

		await userEvent.dblClick(button(dialog, "Add summary"));
		(
			await request(
				"POST",
				`${api}/users/me/backlog/b1/compilation-summary`
			)
		).flush({ data: { backlog: run({ id: "s1" }) } });

		await waitFor(() => expect(changes).toBe(1));
		httpTesting.expectNone(
			`${api}/users/me/backlog/b1/compilation-summary`
		);
	});
});
