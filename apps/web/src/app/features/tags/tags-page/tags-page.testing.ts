import { Location } from "@angular/common";
import { provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import {
	ChangeDetectionStrategy,
	Component,
	signal,
	type Type
} from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { Router, RouterOutlet } from "@angular/router";
import { render, screen, within } from "@testing-library/angular";
import { vi } from "vitest";

import { environment } from "../../../../environments/environment";
import { AuthService } from "../../../core/services/auth";
import {
	type OwnTagGame,
	type PopularTag,
	type UserTag
} from "../../../core/services/mood-tags.model";
import { ToastService } from "../../../core/services/toast";
import { type ToastOptions } from "../../../core/services/toast.model";
import { ViewportService } from "../../../core/services/viewport";
import { tagCode } from "../../../shared/utils/tag-code";
import TagsPage from "./tags-page";

const api = environment.apiUrl;
const SETTLE_ROUNDS = 5;
const tagsUrl = `${api}/users/me/mood-tags`;

@Component({
	selector: "app-tags-page-host",
	imports: [RouterOutlet],
	template: `<router-outlet />`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class TagsPageHost {}

export function userTag(
	tag: string,
	overrides: Partial<UserTag> = {}
): UserTag {
	return {
		tag,
		code: tagCode(tag),
		usageCount: 0,
		description: null,
		favoriteOrder: null,
		icon: null,
		color: null,
		...overrides
	};
}

export function gamesTitled(...titles: string[]): OwnTagGame[] {
	return titles.map(title => ({
		id: tagCode(title),
		code: tagCode(title),
		title,
		ratio: null
	}));
}

export class TagsPageHarness {
	tags: UserTag[] = [];
	games: Record<string, OwnTagGame[]> = {};
	popular: PopularTag[] = [];
	library: { id: string; title: string }[] = [];
	readonly log: { call: string; body: unknown }[] = [];
	readonly backlogQueries: Record<string, string | null>[] = [];
	readonly toast = {
		success: vi.fn<(message: string, options?: ToastOptions) => void>(),
		info: vi.fn(),
		warning: vi.fn(),
		error: vi.fn()
	};
	readonly isPremium = signal(false);

	private httpTesting!: HttpTestingController;
	private fixture!: ComponentFixture<TagsPageHost>;
	private readonly held: { call: string; req: TestRequest }[] = [];
	private holding: ((call: string) => boolean) | null = null;
	private readonly failures = new Map<string, number>();

	setUp() {
		vi.stubGlobal(
			"ResizeObserver",
			class {
				observe = vi.fn();
				unobserve = vi.fn();
				disconnect = vi.fn();
			}
		);
	}

	tearDown() {
		vi.unstubAllGlobals();
		this.holding = null;
		this.held
			.filter(({ req }) => !req.cancelled)
			.forEach(({ req }) =>
				req.flush(null, { status: 500, statusText: "Error" })
			);
		this.answerPending();
		this.httpTesting.verify();
	}

	async open(url = "/tags") {
		const { fixture } = await render(TagsPageHost, {
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: ToastService, useValue: this.toast },
				{
					provide: ViewportService,
					useValue: { isMobile: signal(false) }
				},
				{
					provide: AuthService,
					useValue: {
						isPremium: this.isPremium,
						hasPremiumFeature: () => this.isPremium()
					}
				}
			],
			routes: [
				{ path: "start", children: [] },
				{ path: "tags", component: TagsPage },
				{ path: "tags/:code", children: [] },
				{ path: "backlog", children: [] },
				{ path: "games/:code", children: [] }
			],
			initialRoute: "/start"
		});
		this.fixture = fixture;
		this.httpTesting = TestBed.inject(HttpTestingController);
		await this.navigate(url);
	}

	async navigate(url: string) {
		await TestBed.inject(Router).navigateByUrl(url);
		await this.settle();
	}

	async goBack() {
		TestBed.inject(Location).back();
		await this.settle();
	}

	get url() {
		return TestBed.inject(Router).url;
	}

	get selectedInUrl() {
		return TestBed.inject(Router).parseUrl(this.url).queryParams["tag"];
	}

	calls(call: string) {
		return this.log
			.filter(entry => entry.call === call)
			.map(entry => entry.body);
	}

	hold(call: string) {
		this.holding = candidate => candidate === call;
	}

	stopHolding() {
		this.holding = null;
	}

	takeHeld() {
		const next = this.held.shift();
		if (!next) throw new Error("There is no held request");
		return {
			cancelled: () => next.req.cancelled,
			release: () => this.respond(next.call, next.req)
		};
	}

	failNext(call: string, status = 500) {
		this.failures.set(call, status);
	}

	answerPending() {
		for (let round = 0; round < 10; round++) {
			const pending = this.httpTesting
				.match(() => true)
				.filter(req => !req.cancelled);
			if (pending.length === 0) return;
			pending.forEach(req => this.receive(req));
		}
	}

	async settle() {
		for (let round = 0; round < SETTLE_ROUNDS; round++) {
			TestBed.tick();
			this.answerPending();
			await new Promise(resolve => setTimeout(resolve));
		}
		TestBed.tick();
	}

	child<T>(component: Type<T>): T {
		return this.fixture.debugElement.query(By.directive(component))
			.componentInstance as T;
	}

	hasChild(component: Type<unknown>) {
		return !!this.fixture.debugElement.query(By.directive(component));
	}

	pillNames() {
		return within(screen.getByRole("list", { name: "Your tags" }))
			.getAllByRole("button")
			.map(pill => pill.getAttribute("aria-label"));
	}

	pill(tag: string) {
		return within(
			screen.getByRole("list", { name: "Your tags" })
		).getByRole("button", {
			name: name => name.startsWith(`${tag}, `)
		});
	}

	chosenPills() {
		return within(screen.getByRole("list", { name: "Your tags" }))
			.getAllByRole("button", { pressed: true })
			.map(pill => pill.getAttribute("aria-label"));
	}

	panel(tag: string) {
		return within(screen.getByRole("region", { name: tag }));
	}

	gameTitles() {
		return screen
			.queryAllByRole("link")
			.filter(
				link =>
					link.getAttribute("href")?.startsWith("/games/") &&
					link.getAttribute("tabindex") === "-1"
			)
			.map(link => link.textContent?.trim());
	}

	private receive(req: TestRequest) {
		const { method, url } = req.request;
		const call = `${method} ${decodeURIComponent(url.replace(api, ""))}`;
		this.log.push({ call, body: req.request.body });
		if (this.holding?.(call)) this.held.push({ call, req });
		else this.respond(call, req);
	}

	private respond(call: string, req: TestRequest) {
		const status = this.failures.get(call);
		if (status !== undefined) {
			this.failures.delete(call);
			req.flush(
				{ title: "The server said no." },
				{ status, statusText: "Error" }
			);
			return;
		}
		this.answer(req);
	}

	private answer(req: TestRequest) {
		const { method, url, body, params } = req.request;
		if (url === tagsUrl && method === "GET")
			return req.flush({ data: { tags: this.countedTags() } });
		if (url === tagsUrl && method === "POST") {
			const existing = this.tags.find(
				tag => tag.code === tagCode(body.tag)
			);
			const created = userTag(body.tag, { ...existing, tag: body.tag });
			if (existing) {
				this.games[created.tag] = this.games[existing.tag] ?? [];
				this.tags = this.tags.filter(tag => tag !== existing);
			}
			this.tags = [...this.tags, created];
			return req.flush({ data: created });
		}
		if (url === `${tagsUrl}/favorites`) {
			const names = body.tags as string[];
			this.tags = this.tags.map(tag => ({
				...tag,
				favoriteOrder: names.includes(tag.tag)
					? names.indexOf(tag.tag)
					: null
			}));
			return req.flush({ data: { tags: names } });
		}
		if (url.startsWith(`${tagsUrl}/`)) return this.answerOneTag(req);
		if (url === `${api}/tags/popular`)
			return req.flush({ data: { tags: this.popular } });
		if (url === `${api}/users/me/queue/backlog-ids`)
			return req.flush({ data: { backlogIds: [] } });
		if (url === `${api}/users/me/backlog`) {
			this.backlogQueries.push({
				mood_tags: params.get("mood_tags"),
				status: params.get("status")
			});
			const isLibrarySearch = params.get("sort_by") === "title";
			const backlog = isLibrarySearch
				? this.library.map(game => ({ game, moodTags: [] }))
				: [];
			return req.flush({ data: { backlog, total: backlog.length } });
		}
		if (url === `${api}/users/me/game-shelf`)
			return req.flush({ data: { gameShelf: [], total: 0 } });
		throw new Error(`Unexpected request: ${method} ${url}`);
	}

	private answerOneTag(req: TestRequest) {
		const { method, url, body, params } = req.request;
		const [encodedName, resource] = url
			.slice(tagsUrl.length + 1)
			.split("/");
		const code = tagCode(decodeURIComponent(encodedName));
		const name = this.tags.find(tag => tag.code === code)?.tag;
		if (name === undefined)
			return req.flush(null, { status: 404, statusText: "Not Found" });
		const games = this.games[name] ?? [];

		if (method === "GET") {
			const offset = Number(params.get("offset"));
			const limit = Number(params.get("limit"));
			return req.flush({
				data: {
					tag: name,
					code: tagCode(name),
					total: games.length,
					games: games.slice(offset, offset + limit)
				}
			});
		}
		if (method === "POST" && resource === "games") {
			const added = body.gameIds as string[];
			const titles = this.library
				.filter(game => added.includes(game.id))
				.map(game => game.title);
			this.games[name] = [...games, ...gamesTitled(...titles)];
			return req.flush({
				data: {
					tag: name,
					code: tagCode(name),
					usageCount: this.games[name].length,
					added,
					alreadyTagged: [],
					skipped: []
				}
			});
		}
		if (method === "DELETE") {
			this.tags = this.tags.filter(tag => tag.tag !== name);
			return req.flush(null);
		}
		return this.answerUpdate(req, name);
	}

	private answerUpdate(req: TestRequest, name: string) {
		const { newTag = name, ...changes } = req.request.body;
		const merges =
			tagCode(newTag) !== tagCode(name) &&
			this.tags.some(tag => tag.code === tagCode(newTag));
		if (newTag !== name) {
			this.games[newTag] = [
				...(this.games[newTag] ?? []),
				...(this.games[name] ?? [])
			];
			this.games[name] = [];
		}
		this.tags = merges
			? this.tags.filter(tag => tag.tag !== name)
			: this.tags.map(tag =>
					tag.tag === name
						? {
								...tag,
								...changes,
								tag: newTag,
								code: tagCode(newTag)
							}
						: tag
				);
		return req.flush({ data: { tag: newTag, code: tagCode(newTag) } });
	}

	private countedTags() {
		return this.tags.map(tag => ({
			...tag,
			usageCount: this.games[tag.tag]?.length ?? 0
		}));
	}
}
