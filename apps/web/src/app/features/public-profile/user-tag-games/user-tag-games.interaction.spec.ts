import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, RouterOutlet } from "@angular/router";
import { render, screen, waitFor } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type OwnTagGame } from "../../../core/services/mood-tags.model";
import { UserTagGames } from "./user-tag-games";

@Component({
	selector: "app-user-tag-games-host",
	imports: [RouterOutlet],
	template: `<router-outlet />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class UserTagGamesHost {}

interface FavoriteTag {
	tag: string;
	description: string | null;
	games: OwnTagGame[];
}

interface Failure {
	status: number;
	type: string;
}

function gamesNamed(prefix: string, count: number): OwnTagGame[] {
	return Array.from({ length: count }, (_, index) => ({
		id: `${prefix}-${index}`,
		code: `${prefix}-${index}`,
		title: `${prefix} ${String(index + 1).padStart(2, "0")}`,
		ratio: 50
	}));
}

describe("Tag page of a player", () => {
	let httpTesting: HttpTestingController;
	let tags: Record<string, FavoriteTag>;
	let failures: Record<string, Failure>;
	let requests: string[];
	let heldRequests: TestRequest[];
	let isHolding: boolean;

	function answer(req: TestRequest) {
		const { url, params } = req.request;
		const match = url.match(/\/users\/([^/]+)\/tags\/([^/]+)\/games$/);
		if (!match) throw new Error(`Unexpected request: ${url}`);
		const key = `${match[1]}/${match[2]}`;
		const offset = Number(params.get("offset"));
		const limit = Number(params.get("limit"));
		const failure = failures[key];
		if (failure) {
			req.flush(
				{ type: failure.type },
				{ status: failure.status, statusText: "Error" }
			);
			return;
		}
		const favorite = tags[key];
		req.flush({
			data: {
				tag: favorite.tag,
				code: match[2],
				icon: null,
				color: null,
				description: favorite.description,
				total: favorite.games.length,
				games: favorite.games.slice(offset, offset + limit)
			}
		});
	}

	function answerPending() {
		const pending = httpTesting
			.match(() => true)
			.filter(req => !req.cancelled);
		for (const req of pending) {
			requests.push(
				`${req.request.url.split("/users/")[1]}?${req.request.params.get("offset")}`
			);
			if (isHolding) heldRequests.push(req);
			else answer(req);
		}
	}

	async function untilVisible(assertion: () => void) {
		await waitFor(() => {
			answerPending();
			assertion();
		});
	}

	async function renderPage(route = "/user/ada/tags/cozy") {
		await render(UserTagGamesHost, {
			providers: [provideHttpClient(), provideHttpClientTesting()],
			routes: [
				{ path: "user/:username/tags/:code", component: UserTagGames },
				{ path: "**", children: [] }
			],
			initialRoute: route
		});
		httpTesting = TestBed.inject(HttpTestingController);
	}

	const gameTitles = () =>
		screen
			.queryAllByRole("link")
			.filter(
				link =>
					link.getAttribute("href")?.startsWith("/games/") &&
					link.getAttribute("tabindex") === "-1"
			)
			.map(link => link.textContent?.trim())
			.filter(Boolean);

	const heading = (name: string) =>
		screen.getByRole("heading", { level: 1, name });

	beforeEach(() => {
		tags = {
			"ada/cozy": {
				tag: "cozy ☕",
				description: "For rainy sundays",
				games: gamesNamed("Ada", 30)
			},
			"ada/co-op": {
				tag: "co-op",
				description: null,
				games: gamesNamed("Coop", 1)
			},
			"bob/cozy": {
				tag: "Cozy",
				description: "Bob naps to these",
				games: gamesNamed("Bob", 2)
			},
			"ada/empty": { tag: "empty", description: null, games: [] }
		};
		failures = {};
		requests = [];
		heldRequests = [];
		isHolding = false;
	});

	afterEach(() => {
		isHolding = false;
		answerPending();
		httpTesting.verify();
	});

	it("shows the tag, its description, the player's games and both ways out", async () => {
		await renderPage();

		await untilVisible(() => expect(gameTitles()).toHaveLength(24));
		expect(heading("cozy ☕")).toBeInTheDocument();
		expect(screen.getByText("For rainy sundays")).toBeInTheDocument();
		expect(screen.getByText(/games tagged by @ada/)).toHaveTextContent(
			"30 games tagged by @ada"
		);
		expect(
			screen.getByRole("link", { name: "See this tag from everyone" })
		).toHaveAttribute("href", "/tags/cozy");
		expect(
			screen.getByRole("link", { name: /@ada's profile/ })
		).toHaveAttribute("href", "/user/ada");
	});

	it("loads the next page once even when Load more is double clicked", async () => {
		const user = userEvent.setup();
		await renderPage();
		await untilVisible(() => expect(gameTitles()).toHaveLength(24));

		await user.dblClick(screen.getByRole("button", { name: "Load more" }));
		await untilVisible(() => expect(gameTitles()).toHaveLength(30));

		expect(requests).toEqual([
			"ada/tags/cozy/games?0",
			"ada/tags/cozy/games?24"
		]);
	});

	it.each([
		{ to: "/user/bob/tags/cozy", title: "Cozy", first: "Bob 01" },
		{ to: "/user/ada/tags/co-op", title: "co-op", first: "Coop 01" }
	])(
		"clears the previous page at once when the URL changes to $to",
		async ({ to, title, first }) => {
			await renderPage();
			await untilVisible(() => expect(gameTitles()).toHaveLength(24));
			isHolding = true;

			await TestBed.inject(Router).navigateByUrl(to);
			await untilVisible(() => expect(heldRequests).toHaveLength(1));

			expect(gameTitles()).toEqual([]);
			expect(
				screen.queryByText("For rainy sundays")
			).not.toBeInTheDocument();
			expect(
				screen.queryByRole("heading", { name: "cozy ☕" })
			).not.toBeInTheDocument();

			isHolding = false;
			answer(heldRequests[0]);
			await untilVisible(() =>
				expect(heading(title)).toBeInTheDocument()
			);
			expect(gameTitles()[0]).toBe(first);
		}
	);

	it("drops the slow answer of the previous player", async () => {
		isHolding = true;
		await renderPage();
		await untilVisible(() => expect(heldRequests).toHaveLength(1));
		isHolding = false;

		await TestBed.inject(Router).navigateByUrl("/user/bob/tags/cozy");

		await untilVisible(() =>
			expect(gameTitles()).toEqual(["Bob 01", "Bob 02"])
		);
		expect(heldRequests[0].cancelled).toBe(true);
	});

	it("drops a slow next page when the user jumps to another tag", async () => {
		const user = userEvent.setup();
		await renderPage();
		await untilVisible(() => expect(gameTitles()).toHaveLength(24));
		isHolding = true;
		await user.click(screen.getByRole("button", { name: "Load more" }));
		await untilVisible(() => expect(heldRequests).toHaveLength(1));
		isHolding = false;

		await TestBed.inject(Router).navigateByUrl("/user/ada/tags/co-op");

		await untilVisible(() => expect(gameTitles()).toEqual(["Coop 01"]));
		expect(heldRequests[0].cancelled).toBe(true);
	});

	it("explains an empty tag and leads back to the profile", async () => {
		await renderPage("/user/ada/tags/empty");

		await untilVisible(() =>
			expect(
				screen.getByRole("heading", {
					name: "No games with this tag yet"
				})
			).toBeInTheDocument()
		);
		expect(
			screen.getByRole("link", { name: "Back to profile" })
		).toHaveAttribute("href", "/user/ada");
	});

	it.each([
		{
			failure: { status: 403, type: "USER_PRIVATE" },
			title: "These tags are private"
		},
		{
			failure: { status: 404, type: "MOOD_TAGS_TAG_NOT_FOUND" },
			title: "Tag not found"
		},
		{
			failure: { status: 404, type: "USER_NOT_FOUND" },
			title: "Player not found"
		}
	])("shows $title for $failure.type", async ({ failure, title }) => {
		failures["ada/cozy"] = failure;
		await renderPage();

		await untilVisible(() => expect(heading(title)).toBeInTheDocument());
		expect(
			screen.queryByRole("link", { name: "See this tag from everyone" })
		).not.toBeInTheDocument();
	});

	it("leaves the not found state when the user opens a tag that exists", async () => {
		failures["ada/cozy"] = {
			status: 404,
			type: "MOOD_TAGS_TAG_NOT_FOUND"
		};
		await renderPage();
		await untilVisible(() =>
			expect(heading("Tag not found")).toBeInTheDocument()
		);

		await TestBed.inject(Router).navigateByUrl("/user/ada/tags/co-op");

		await untilVisible(() => expect(heading("co-op")).toBeInTheDocument());
	});

	it("retries after a server failure without treating it as missing", async () => {
		const user = userEvent.setup();
		failures["ada/cozy"] = { status: 500, type: "INTERNAL_ERROR" };
		await renderPage();
		await untilVisible(() =>
			expect(screen.getByRole("alert")).toHaveTextContent(
				"Couldn't load this tag"
			)
		);
		failures = {};

		await user.click(screen.getByRole("button", { name: "Try again" }));

		await untilVisible(() => expect(gameTitles()).toHaveLength(24));
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	});
});
