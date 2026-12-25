import "@testing-library/jest-dom/vitest";

import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, RouterOutlet } from "@angular/router";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../environments/environment";
import { AuthService } from "../../../core/services/auth";
import { GameDetail } from "./game-detail";

@Component({
	selector: "app-game-detail-tags-host",
	imports: [RouterOutlet],
	template: `<router-outlet />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class GameDetailTagsHost {}

const api = environment.apiUrl;

function game(id: string, code: string, title: string) {
	return {
		id,
		code,
		title,
		description: "A game.",
		isDlc: false,
		platforms: [],
		genres: [],
		scores: [],
		times: [],
		dlcs: [],
		parentGame: null,
		externalLinks: []
	};
}

describe("GameDetail tags", () => {
	let http: HttpTestingController;
	let leaveHero: () => void;

	function answer(req: TestRequest) {
		const { url } = req.request;
		if (url === `${api}/games/hades`)
			return req.flush({ data: { game: game("g1", "hades", "Hades") } });
		if (url === `${api}/games/celeste`)
			return req.flush({
				data: { game: game("g2", "celeste", "Celeste") }
			});
		if (url === `${api}/tags/popular`)
			return req.flush({
				data: {
					tags: [{ tag: "cozy", code: "cozy", games: 3, players: 4 }]
				}
			});
		if (url.endsWith("/tags") || url.endsWith("/mood-tags"))
			return req.flush({ data: { tags: [] } });
		if (url.endsWith("/friends-activity") || url.endsWith("/friends"))
			return req.flush({ data: { friends: [] } });
		if (url.endsWith("/players"))
			return req.flush({ data: { players: [] } });
		if (url.endsWith("/reviews"))
			return req.flush({ data: { reviews: [] } });
		if (url.endsWith("/lists"))
			return req.flush({ data: { lists: [], myLists: [] } });
		if (url === `${api}/score-sources`)
			return req.flush({ data: { sources: [] } });
		if (url.endsWith("/game-ids"))
			return req.flush({ data: { gameIds: [] } });
		if (url === `${api}/users/me/backlog`)
			return req.flush({ data: { backlog: [], total: 0 } });
		if (url === `${api}/users/me/game-shelf`)
			return req.flush({ data: { gameShelf: [], total: 0 } });
		if (url === `${api}/users/me/queue`)
			return req.flush({ data: { queue: [], total: 0 } });
		return req.flush({ data: { games: [], total: 0 } });
	}

	function answerPending() {
		for (let round = 0; round < 10; round++) {
			const pending = http.match(() => true).filter(r => !r.cancelled);
			if (pending.length === 0) return;
			pending.forEach(answer);
		}
	}

	async function untilVisible(assertion: () => void) {
		await waitFor(() => {
			answerPending();
			assertion();
		});
	}

	const favoriteButtons = () =>
		screen.getAllByRole("button", { name: "Add to favorites" });
	const tagField = () => screen.getByRole("combobox", { name: "Add a tag" });

	async function openHades(isLoggedIn = true) {
		await render(GameDetailTagsHost, {
			providers: [provideHttpClient(), provideHttpClientTesting()],
			routes: [{ path: "games/:code", component: GameDetail }],
			configureTestBed: testBed =>
				testBed.overrideProvider(AuthService, {
					useValue: {
						isLoggedIn: signal(isLoggedIn),
						user: signal(null),
						isAdmin: signal(false),
						isModerator: signal(false)
					}
				}),
			initialRoute: "/games/hades"
		});
		http = TestBed.inject(HttpTestingController);
		await untilVisible(() =>
			expect(screen.getByText(/^No (public )?tags yet/)).toBeVisible()
		);
	}

	beforeEach(() => {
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
		vi.stubGlobal(
			"IntersectionObserver",
			class {
				constructor(
					notify: (entries: { isIntersecting: boolean }[]) => void
				) {
					leaveHero = () => notify([{ isIntersecting: false }]);
				}
				observe = vi.fn();
				unobserve = vi.fn();
				disconnect = vi.fn();
			}
		);
	});

	afterEach(() => {
		answerPending();
		vi.unstubAllGlobals();
	});

	it("shows the tags once, between the hero and About", async () => {
		await openHades();

		const strip = screen.getByRole("region", { name: "Players tag it as" });
		const about = screen.getByRole("region", { name: "About" });
		const title = screen.getByRole("heading", { level: 1, name: "Hades" });

		expect(
			title.compareDocumentPosition(strip) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
		expect(
			strip.compareDocumentPosition(about) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
		expect(
			within(strip).getByRole("link", { name: "Manage" })
		).toHaveAttribute("href", "/tags");
	});

	it("shows visitors a read-only strip without Manage", async () => {
		await openHades(false);

		const strip = screen.getByRole("region", { name: "Players tag it as" });
		expect(within(strip).queryByRole("link")).not.toBeInTheDocument();
		expect(within(strip).queryByRole("combobox")).not.toBeInTheDocument();
	});

	it("takes the bottom bar away while the suggestions are open and brings it back", async () => {
		const user = userEvent.setup();
		await openHades();
		leaveHero();
		await untilVisible(() => expect(favoriteButtons()).toHaveLength(2));

		await user.click(tagField());
		await untilVisible(() =>
			expect(
				screen.getByRole("option", { name: /cozy/ })
			).toBeInTheDocument()
		);
		expect(favoriteButtons()).toHaveLength(1);

		await user.keyboard("{Escape}");
		await untilVisible(() => expect(favoriteButtons()).toHaveLength(2));
	});

	it("brings the bottom bar back after leaving for another game with the suggestions open", async () => {
		await openHades();
		leaveHero();
		fireEvent.focus(tagField());
		await untilVisible(() => expect(favoriteButtons()).toHaveLength(1));

		await TestBed.inject(Router).navigateByUrl("/games/celeste");
		await untilVisible(() =>
			expect(
				screen.getByRole("heading", { level: 1, name: "Celeste" })
			).toBeInTheDocument()
		);
		leaveHero();
		await untilVisible(() => expect(favoriteButtons()).toHaveLength(2));
	});
});
