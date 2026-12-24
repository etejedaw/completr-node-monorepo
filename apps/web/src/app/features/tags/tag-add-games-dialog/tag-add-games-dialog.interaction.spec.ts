import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../environments/environment";
import { ViewportService } from "../../../core/services/viewport";
import { TagAddGamesDialog } from "./tag-add-games-dialog";

const api = environment.apiUrl;
const PAGE_SIZE = 50;

interface LibraryEntry {
	game: { id: string; title: string };
	moodTags: string[];
}

function entry(id: string, title: string, moodTags: string[] = []) {
	return { game: { id, title }, moodTags };
}

describe("TagAddGamesDialog", () => {
	let httpTesting: HttpTestingController;
	let fixture: ComponentFixture<TagAddGamesDialog>;
	let runs: LibraryEntry[];
	let copies: LibraryEntry[];
	let failLibrary: boolean;
	let heldSearch: string | null;
	let heldRequests: TestRequest[];
	let searches: string[];
	let posts: TestRequest[];
	const added = vi.fn();
	const tagMissing = vi.fn();
	const closed = vi.fn();

	function answerLibrary(req: TestRequest) {
		if (failLibrary)
			return req.flush(null, { status: 500, statusText: "Error" });
		const { url, params } = req.request;
		const search = (params.get("search") ?? "").toLowerCase();
		const offset = Number(params.get("offset"));
		const isBacklog = url.endsWith("/backlog");
		const matches = (isBacklog ? runs : copies).filter(({ game }) =>
			game.title.toLowerCase().includes(search)
		);
		req.flush({
			data: {
				[isBacklog ? "backlog" : "gameShelf"]: matches.slice(
					offset,
					offset + PAGE_SIZE
				),
				total: matches.length
			}
		});
	}

	function answer(req: TestRequest) {
		const { method, url, params } = req.request;
		if (method === "POST") {
			expect(url).toBe(`${api}/users/me/mood-tags/cozy/games`);
			posts.push(req);
			return;
		}
		const search = params.get("search") ?? "";
		if (url.endsWith("/backlog")) searches.push(search);
		if (search === heldSearch) {
			heldRequests.push(req);
			return;
		}
		answerLibrary(req);
	}

	function answerPending() {
		httpTesting
			.match(() => true)
			.filter(
				req =>
					!req.cancelled &&
					!posts.includes(req) &&
					!heldRequests.includes(req)
			)
			.forEach(answer);
	}

	async function untilVisible(assertion: () => void) {
		await waitFor(() => {
			answerPending();
			assertion();
		});
	}

	async function renderDialog() {
		const view = await render(TagAddGamesDialog, {
			inputs: { tag: { tag: "cozy", code: "cozy" } },
			on: { added, tagMissing, closed },
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{
					provide: ViewportService,
					useValue: { isMobile: signal(false) }
				}
			]
		});
		fixture = view.fixture;
		httpTesting = TestBed.inject(HttpTestingController);
	}

	const box = (name: string) => screen.getByRole("checkbox", { name });
	const boxNames = () =>
		screen
			.getAllByRole("checkbox")
			.map(item => item.getAttribute("aria-label"));
	const search = (value: string) =>
		fireEvent.input(
			screen.getByRole("textbox", { name: "Search your library" }),
			{ target: { value } }
		);

	beforeEach(() => {
		runs = [
			entry("celeste", "Celeste"),
			entry("celeste", "Celeste"),
			entry("hades", "Hades", ["cozy"]),
			entry("tunic", "Tunic", ["Cozy!!"])
		];
		copies = [entry("celeste", "Celeste"), entry("abzu", "Abzu")];
		failLibrary = false;
		heldSearch = null;
		heldRequests = [];
		searches = [];
		posts = [];
		vi.clearAllMocks();
	});

	afterEach(() => {
		answerPending();
		httpTesting.verify();
	});

	it("lists every library game once and locks the ones that already have the tag", async () => {
		await renderDialog();
		expect(screen.getByText("Loading your library")).toBeInTheDocument();
		await untilVisible(() =>
			expect(boxNames()).toEqual([
				"Abzu",
				"Celeste",
				"Hades, already tagged",
				"Tunic, already tagged"
			])
		);

		const tagged = box("Hades, already tagged");
		expect(tagged).toBeChecked();
		expect(tagged).toHaveAttribute("aria-disabled", "true");
		await userEvent.setup().click(tagged);
		expect(screen.getByText("0 selected")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Add games" })
		).toBeDisabled();
	});

	it("keeps the selection across searches and sends it once on a double click", async () => {
		const user = userEvent.setup();
		await renderDialog();
		await untilVisible(() => expect(box("Abzu")).toBeInTheDocument());

		await user.click(box("Abzu"));
		for (const value of ["c", "ce", "cel"]) search(value);
		await untilVisible(() => expect(boxNames()).toEqual(["Celeste"]));
		expect(searches).toEqual(["", "cel"]);
		await user.click(box("Celeste"));
		search("");
		await untilVisible(() => expect(boxNames()).toHaveLength(4));
		expect(box("Abzu")).toBeChecked();
		expect(box("Celeste")).toBeChecked();

		await user.dblClick(
			screen.getByRole("button", { name: "Add 2 games" })
		);
		answerPending();

		expect(posts).toHaveLength(1);
		expect(posts[0].request.body).toEqual({ gameIds: ["abzu", "celeste"] });
		expect(screen.getByRole("button", { name: "Adding…" })).toBeDisabled();
		await user.keyboard("{Escape}");
		expect(closed).not.toHaveBeenCalled();

		posts[0].flush({ data: { added: ["abzu", "celeste"] } });
		expect(added).toHaveBeenCalledExactlyOnceWith({
			added: ["abzu", "celeste"]
		});
	});

	it("drops the slow answer of an older search", async () => {
		await renderDialog();
		await untilVisible(() => expect(boxNames()).toHaveLength(4));
		heldSearch = "abzu";
		search("abzu");
		await untilVisible(() => expect(heldRequests).toHaveLength(2));

		search("cel");
		await untilVisible(() => expect(boxNames()).toEqual(["Celeste"]));

		expect(heldRequests.every(req => req.cancelled)).toBe(true);
	});

	it("keeps the selection and allows a retry when saving fails", async () => {
		const user = userEvent.setup();
		await renderDialog();
		await untilVisible(() => expect(box("Abzu")).toBeInTheDocument());
		await user.click(box("Abzu"));
		await user.click(screen.getByRole("button", { name: "Add 1 game" }));
		answerPending();

		posts[0].flush(null, { status: 500, statusText: "Error" });
		await fixture.whenStable();

		expect(screen.getByText(/Couldn't add the games/)).toBeInTheDocument();
		expect(box("Abzu")).toBeChecked();
		await user.click(screen.getByRole("button", { name: "Add 1 game" }));
		answerPending();
		expect(posts).toHaveLength(2);
		posts[1].flush({ data: { added: ["abzu"] } });
		expect(added).toHaveBeenCalledTimes(1);
	});

	it("reports a tag deleted in another tab", async () => {
		const user = userEvent.setup();
		await renderDialog();
		await untilVisible(() => expect(box("Abzu")).toBeInTheDocument());
		await user.click(box("Abzu"));
		await user.click(screen.getByRole("button", { name: "Add 1 game" }));
		answerPending();

		posts[0].flush(null, { status: 404, statusText: "Not Found" });

		expect(tagMissing).toHaveBeenCalledTimes(1);
		expect(added).not.toHaveBeenCalled();
	});

	it("offers a retry when the library fails to load", async () => {
		const user = userEvent.setup();
		failLibrary = true;
		await renderDialog();
		await untilVisible(() =>
			expect(screen.getByRole("alert")).toHaveTextContent(
				"Couldn't load your library"
			)
		);

		failLibrary = false;
		await user.click(
			within(screen.getByRole("alert")).getByRole("button", {
				name: "Try again"
			})
		);

		await untilVisible(() => expect(boxNames()).toHaveLength(4));
	});

	it("tells an empty library apart from a search without matches", async () => {
		const user = userEvent.setup();
		await renderDialog();
		await untilVisible(() => expect(boxNames()).toHaveLength(4));
		search("zzz");
		await untilVisible(() =>
			expect(
				screen.getByText("No matches in your library")
			).toBeInTheDocument()
		);

		runs = [];
		copies = [];
		await user.click(
			screen.getAllByRole("button", { name: "Clear search" }).at(-1)!
		);
		await untilVisible(() =>
			expect(
				screen.getByText("Your library is empty")
			).toBeInTheDocument()
		);
	});

	it("loads more games once, without repeating any, and stops the selection at 100", async () => {
		const user = userEvent.setup();
		runs = Array.from({ length: 110 }, (_, index) =>
			entry(`g${index}`, `Game ${String(index).padStart(3, "0")}`)
		);
		copies = [entry("g60", "Game 060")];
		await renderDialog();
		await untilVisible(() => expect(boxNames()).toHaveLength(51));

		await user.dblClick(screen.getByRole("button", { name: "Load more" }));
		await untilVisible(() => expect(boxNames()).toHaveLength(100));
		await user.click(screen.getByRole("button", { name: "Load more" }));
		await untilVisible(() => expect(boxNames()).toHaveLength(110));
		expect(new Set(boxNames()).size).toBe(110);
		expect(searches).toHaveLength(3);

		screen
			.getAllByRole("checkbox")
			.slice(0, 100)
			.forEach(item => fireEvent.click(item));
		await fixture.whenStable();

		expect(screen.getByText("100 selected")).toBeInTheDocument();
		expect(box("Game 109")).toHaveAttribute("aria-disabled", "true");
		expect(
			screen.getByText("You can add up to 100 games at a time.")
		).toBeInTheDocument();
		await user.click(
			screen.getByRole("button", { name: "Clear selection" })
		);
		expect(screen.getByText("0 selected")).toBeInTheDocument();
	});
});
