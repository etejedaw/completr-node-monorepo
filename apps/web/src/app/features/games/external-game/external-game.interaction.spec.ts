import "@testing-library/jest-dom/vitest";

import { Location } from "@angular/common";
import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting
} from "@angular/common/http/testing";
import { ChangeDetectionStrategy, Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, RouterOutlet, type Routes } from "@angular/router";
import { render, screen, waitFor } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { environment } from "../../../../environments/environment";
import { routes as appRoutes } from "../../../app.routes";
import { EXTERNAL_LINK_SOURCES } from "../game-detail/game-external-links";

@Component({
	selector: "app-external-game-host",
	imports: [RouterOutlet],
	template: `<router-outlet />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class ExternalGameHost {}

@Component({
	selector: "app-stub-page",
	template: `<p>Stub page</p>`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class StubPage {}

const api = `${environment.apiUrl}/games/external`;
const SOURCES = Object.keys(EXTERNAL_LINK_SOURCES);

function linkedGame(code: string, variant: string | null = null) {
	return {
		id: code,
		code,
		title: `Title ${code}`,
		variant,
		coverUrl: null,
		backgroundUrl: null,
		releaseAt: "2019-02-14"
	};
}

function shellGameRoutes(): Routes {
	const children = appRoutes.flatMap(route => route.children ?? []);
	return children
		.filter(({ path }) => path?.startsWith("games/"))
		.map(route =>
			route.path === "games/:code"
				? { path: route.path, component: StubPage }
				: route
		);
}

describe("ExternalGame", () => {
	let http: HttpTestingController;
	let router: Router;

	async function open(url: string) {
		const { fixture } = await render(ExternalGameHost, {
			providers: [provideHttpClient(), provideHttpClientTesting()],
			routes: [
				{ path: "start", component: StubPage },
				...shellGameRoutes()
			],
			initialRoute: "start"
		});
		http = TestBed.inject(HttpTestingController);
		router = TestBed.inject(Router);
		await router.navigateByUrl(url);
		fixture.detectChanges();
	}

	function pending(url: string) {
		return waitFor(() => http.expectOne(`${api}/${url}`));
	}

	afterEach(() => http.verify());

	it.each(SOURCES)("sends a %s link to the game", async source => {
		await open(`/games/${source}/some-id`);

		(await pending(`${source}/some-id`)).flush({
			data: { games: [linkedGame("hades")] }
		});

		await waitFor(() => expect(router.url).toBe("/games/hades"));
	});

	it("leaves no trace of the link in the history", async () => {
		await open("/games/steam/1145360");
		(await pending("steam/1145360")).flush({
			data: { games: [linkedGame("hades")] }
		});
		await waitFor(() => expect(router.url).toBe("/games/hades"));

		TestBed.inject(Location).back();

		await waitFor(() => expect(router.url).toBe("/start"));
	});

	it("keeps opening games by code", async () => {
		await open("/games/steam");

		expect(router.url).toBe("/games/steam");
		expect(screen.getByText("Stub page")).toBeInTheDocument();
	});

	it("lets the user choose between variants", async () => {
		await open("/games/hltb/500");
		(await pending("hltb/500")).flush({
			data: {
				games: [
					linkedGame("halo-1", "Halo: CE"),
					linkedGame("halo-2", "Halo 2")
				]
			}
		});

		expect(
			await screen.findByRole("heading", {
				level: 1,
				name: "Which one are you looking for?"
			})
		).toBeInTheDocument();
		expect(router.url).toBe("/games/hltb/500");
		expect(screen.getByText("HowLongToBeat")).toBeInTheDocument();
		await userEvent.click(screen.getByRole("link", { name: /Halo 2/ }));

		await waitFor(() => expect(router.url).toBe("/games/halo-2"));
	});

	it("says the game was not found on a 404", async () => {
		await open("/games/steam/1");
		(await pending("steam/1")).flush(
			{ type: "GAME_NOT_FOUND" },
			{ status: 404, statusText: "Not Found" }
		);

		expect(
			await screen.findByRole("heading", { name: "Game not found" })
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Browse the catalog" })
		).toHaveAttribute("href", "/games");
	});

	it("offers a retry when the API fails and recovers", async () => {
		await open("/games/steam/2");
		(await pending("steam/2")).flush(null, {
			status: 503,
			statusText: "Unavailable"
		});
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Couldn't load this game"
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Try again" })
		);
		(await pending("steam/2")).flush({
			data: { games: [linkedGame("celeste")] }
		});

		await waitFor(() => expect(router.url).toBe("/games/celeste"));
	});

	it("ignores the answer of a link the user already replaced", async () => {
		await open("/games/steam/3");
		const abandoned = await pending("steam/3");

		await router.navigateByUrl("/games/steam/4");
		const current = await pending("steam/4");

		expect(abandoned.cancelled).toBe(true);
		current.flush({ data: { games: [linkedGame("tunic")] } });
		await waitFor(() => expect(router.url).toBe("/games/tunic"));
	});

	it("does not drag back a user who left before the answer", async () => {
		await open("/games/steam/5");
		const abandoned = await pending("steam/5");

		await router.navigateByUrl("/start");

		expect(abandoned.cancelled).toBe(true);
		expect(router.url).toBe("/start");
	});
});
