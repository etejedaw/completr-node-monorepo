import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { render, screen, waitFor } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";
import { NgpDialogRef } from "ng-primitives/dialog";

import { type BacklogEntry } from "../../../core/models";
import { type CompilationPrompt } from "../backlog.model";
import { CompilationPrompts } from "../compilation-prompts/compilation-prompts";
import { BacklogModal } from "./backlog-modal";

function entry(overrides: Partial<BacklogEntry> = {}): BacklogEntry {
	return {
		id: "b1",
		status: "playing",
		isPublic: true,
		score: 4,
		duration: 20,
		notes: "Old notes",
		game: { id: "g1", code: "me1", title: "Mass Effect", isDlc: false },
		platform: { id: "p1", abbreviation: "PC" },
		compilationGame: { id: "c1", code: "trilogy", title: "Trilogy" },
		...overrides
	};
}

function summary(): BacklogEntry {
	return {
		...entry({
			id: "s1",
			status: "completed",
			compilationGame: null,
			isCompilationSummary: true,
			compilationPartsCount: 3,
			realDuration: 55,
			startedAt: "2026-01-01",
			finishedAt: "2026-03-05"
		}),
		score: null,
		duration: null
	} as unknown as BacklogEntry;
}

describe("BacklogModal with compilations", () => {
	let httpTesting: HttpTestingController;
	const close = vi.fn();
	const runSaved = vi.fn();
	const finishRequested = vi.fn();
	const patches: unknown[] = [];
	const requested: string[] = [];
	let patchFailure: number | null;
	let prompt: CompilationPrompt | null;
	let promptFailure: number | null;

	function answer(req: TestRequest, current: BacklogEntry) {
		const { method, url, body } = req.request;
		requested.push(`${method} ${url}`);
		if (method === "PATCH") {
			patches.push(body);
			if (patchFailure)
				return req.flush(
					{ title: "This summary is locked" },
					{ status: patchFailure, statusText: "Failed" }
				);
			return req.flush({
				data: {
					backlog: { ...current, ...body },
					queueRemoved: false
				}
			});
		}
		if (url.endsWith("/compilation-prompt"))
			return promptFailure
				? req.flush(null, {
						status: promptFailure,
						statusText: "Failed"
					})
				: req.flush({ data: { prompt } });
		if (url.endsWith("/score-sources"))
			return req.flush({ data: { sources: [] } });
		if (url.endsWith("/mood-tags"))
			return req.flush({ data: { tags: [] } });
		if (url.endsWith("/games/me1"))
			return req.flush({
				data: { game: { ...current.game, platforms: [], genres: [] } }
			});
		if (url.includes("/queue")) return req.flush({ data: { queue: [] } });
		if (url.endsWith("/progress"))
			return req.flush({ data: { progress: [] } });
		if (url.endsWith("/coop")) return req.flush({ data: { members: [] } });
		if (url.endsWith("/tags")) return req.flush({ data: { tags: [] } });
		throw new Error(`Unexpected request: ${method} ${url}`);
	}

	async function openDetail(current: BacklogEntry) {
		await render(BacklogModal, {
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{
					provide: CompilationPrompts,
					useValue: { runSaved, finishRequested }
				},
				{
					provide: NgpDialogRef,
					useValue: {
						data: {
							entry: current,
							preselectedGame: null,
							preselectedCompilationParent: null,
							preselectAddToQueue: false
						},
						close
					}
				}
			],
			routes: []
		});
		httpTesting = TestBed.inject(HttpTestingController);
	}

	async function openEditor(current: BacklogEntry) {
		await openDetail(current);
		await userEvent.click(screen.getByRole("button", { name: "Edit" }));
	}

	function answerPending(current: BacklogEntry) {
		for (let round = 0; round < 6; round++)
			httpTesting
				.match(() => true)
				.filter(req => !req.cancelled)
				.forEach(req => answer(req, current));
	}

	beforeEach(() => {
		vi.clearAllMocks();
		patches.length = 0;
		requested.length = 0;
		patchFailure = null;
		prompt = null;
		promptFailure = null;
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

	it("shows only rating, notes and visibility when editing a summary", async () => {
		await openEditor(summary());

		expect(
			screen.getByRole("dialog", { name: "Edit summary" })
		).toHaveTextContent("Compilation · 3 games");
		expect(screen.getByLabelText(/^Notes/)).toHaveValue("Old notes");
		expect(screen.getAllByRole("switch")).toHaveLength(1);
		expect(
			screen.getByRole("switch", { name: "Public run" })
		).toBeChecked();
		for (const hidden of ["Status", /^Started/, /^Finished/, /^Real dur/])
			expect(screen.queryByLabelText(hidden)).not.toBeInTheDocument();
		expect(screen.queryByText("Played with")).not.toBeInTheDocument();
		expect(screen.queryByRole("tab")).not.toBeInTheDocument();
	});

	it("sends only the editable fields once and never asks for a prompt", async () => {
		const current = summary();
		await openEditor(current);
		await userEvent.clear(screen.getByLabelText(/^Notes/));
		await userEvent.click(
			screen.getByRole("switch", { name: "Public run" })
		);

		await userEvent.dblClick(screen.getByRole("button", { name: "Save" }));
		answerPending(current);

		expect(patches).toEqual([
			{ userRating: null, notes: null, isPublic: false }
		]);
		expect(close).toHaveBeenCalledWith("saved");
		expect(runSaved).not.toHaveBeenCalled();
		expect(requested.some(url => /coop|progress|queue/.test(url))).toBe(
			false
		);
	});

	it("keeps the summary open with the reason when the API rejects it", async () => {
		const current = summary();
		patchFailure = 409;
		await openEditor(current);

		await userEvent.click(screen.getByRole("button", { name: "Save" }));
		answerPending(current);

		expect(
			await screen.findByText("This summary is locked")
		).toBeInTheDocument();
		expect(close).not.toHaveBeenCalled();
	});

	it("reports the saved run once after the modal closes", async () => {
		const current = entry();
		await openEditor(current);

		await userEvent.dblClick(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => {
			answerPending(current);
			expect(runSaved).toHaveBeenCalled();
		});

		expect(patches).toHaveLength(1);
		expect(runSaved).toHaveBeenCalledExactlyOnceWith({
			run: expect.objectContaining({ id: "b1" }),
			previousStatus: "playing"
		});
		expect(close.mock.invocationCallOrder[0]).toBeLessThan(
			runSaved.mock.invocationCallOrder[0]
		);
	});

	const finishPrompt = {
		type: "finish",
		compilation: { id: "c1", code: "trilogy", title: "Trilogy" },
		parts: []
	} as unknown as CompilationPrompt;
	const nextPrompt = { ...finishPrompt, type: "next" } as CompilationPrompt;
	const summaryButton = () =>
		screen.queryByRole("button", { name: /Add compilation summary/ });

	it("closes the detail and asks for the summary once from a finished run", async () => {
		const current = entry({ status: "completed" });
		prompt = finishPrompt;
		await openDetail(current);
		answerPending(current);

		await userEvent.dblClick(
			await screen.findByRole("button", {
				name: /Add compilation summary/
			})
		);

		expect(close).toHaveBeenCalledOnce();
		expect(finishRequested).toHaveBeenCalledExactlyOnceWith(
			"b1",
			finishPrompt
		);
	});

	it.each([
		["a game is still missing", nextPrompt, null],
		["there is nothing to finish", null, null],
		["the check fails", finishPrompt, 500]
	])("does not offer the summary when %s", async (_, answered, failure) => {
		const current = entry({ status: "completed" });
		prompt = answered;
		promptFailure = failure;
		await openDetail(current);
		answerPending(current);

		await waitFor(() =>
			expect(
				requested.some(url => url.endsWith("/compilation-prompt"))
			).toBe(true)
		);
		expect(summaryButton()).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Edit" })).toBeEnabled();
	});

	it.each([
		["an unfinished run", entry()],
		[
			"a standalone run",
			entry({ status: "completed", compilationGame: null })
		],
		["a summary", summary()]
	])("does not check for a summary from %s", async (_, current) => {
		await openDetail(current);
		answerPending(current);

		expect(requested.some(url => url.endsWith("/compilation-prompt"))).toBe(
			false
		);
		expect(summaryButton()).not.toBeInTheDocument();
	});
});
