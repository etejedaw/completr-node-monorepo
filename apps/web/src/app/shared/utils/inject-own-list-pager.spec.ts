import { HttpClient, provideHttpClient } from "@angular/common/http";
import {
	HttpTestingController,
	provideHttpClientTesting,
	type TestRequest
} from "@angular/common/http/testing";
import {
	ChangeDetectionStrategy,
	Component,
	inject,
	signal
} from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { environment } from "../../../environments/environment";
import { type User } from "../../core/models";
import { AuthService } from "../../core/services/auth";
import { ThemeService } from "../../core/services/theme";
import { injectLatestLoader } from "./inject-latest-loader";
import { injectOwnListPager } from "./inject-own-list-pager";

const LIST_URL = "/own-list";
const USER_URL = `${environment.apiUrl}/users/me`;

@Component({
	selector: "app-pager-host",
	template: "",
	changeDetection: ChangeDetectionStrategy.OnPush
})
class PagerHost {
	private readonly http = inject(HttpClient);
	readonly loader = injectLatestLoader();
	readonly pager = injectOwnListPager(() => this.load());
	readonly rows = signal<string[]>([]);

	load() {
		this.loader.load(
			this.pager.fetch(page =>
				this.http.get<string[]>(LIST_URL, { params: { ...page } })
			),
			{ next: rows => this.rows.set(rows) }
		);
	}

	goTo(offset: number) {
		this.pager.offset.set(offset);
		this.load();
	}
}

function account(overrides: Partial<User> = {}): User {
	return {
		id: "u1",
		username: "ada",
		premiumAccess: { active: false, source: null, expiresAt: null },
		premiumFeatures: ["pagination.extended"],
		largePagesEnabled: true,
		...overrides
	} as User;
}

const FREE_ACCOUNT = account({ premiumFeatures: [] });

describe("injectOwnListPager", () => {
	let httpTesting: HttpTestingController;
	let auth: AuthService;

	beforeEach(() => {
		localStorage.clear();
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{ provide: ThemeService, useValue: { setLocal: vi.fn() } }
			]
		});
		httpTesting = TestBed.inject(HttpTestingController);
		auth = TestBed.inject(AuthService);
	});

	afterEach(() => httpTesting.verify());

	function expectList(limit: number, offset: number): TestRequest {
		const req = httpTesting.expectOne(req => req.url === LIST_URL);
		expect(req.request.params.get("limit")).toBe(String(limit));
		expect(req.request.params.get("offset")).toBe(String(offset));
		return req;
	}

	function answerUser(user: User) {
		httpTesting.expectOne(USER_URL).flush({ data: { user } });
	}

	function signIn(user: User) {
		auth.loadUser().subscribe();
		answerUser(user);
	}

	function rejectPageSize(req: TestRequest) {
		req.flush(
			{ type: "PAGE_SIZE_PREMIUM" },
			{ status: 402, statusText: "Payment Required" }
		);
	}

	function createHost() {
		const fixture = TestBed.createComponent(PagerHost);
		fixture.detectChanges();
		return { fixture, host: fixture.componentInstance };
	}

	it.each([
		["with access", account(), 150],
		["with the option off", account({ largePagesEnabled: false }), 100],
		["without access", FREE_ACCOUNT, 100]
	])("requests the page size of an account %s", (_case, user, limit) => {
		signIn(user);
		const { host } = createHost();

		host.load();

		expectList(limit, 0).flush([]);
		expect(host.pager.limit()).toBe(limit);
	});

	it("waits for the user in flight and loads only once at the final size", () => {
		auth.loadUser().subscribe();
		const { fixture, host } = createHost();

		host.load();
		fixture.detectChanges();
		httpTesting.expectNone(req => req.url === LIST_URL);
		answerUser(account());
		fixture.detectChanges();

		expectList(150, 0).flush(["a"]);
		fixture.detectChanges();
		httpTesting.expectNone(req => req.url === LIST_URL);
		expect(host.rows()).toEqual(["a"]);
	});

	it("sends one request when the list is asked for several times while the user loads", () => {
		auth.loadUser().subscribe();
		const { fixture, host } = createHost();

		host.load();
		host.load();
		host.load();
		answerUser(account());
		fixture.detectChanges();

		expectList(150, 0).flush([]);
	});

	it("still loads the list when the user cannot be loaded", () => {
		auth.loadUser().subscribe({ error: () => undefined });
		const { host } = createHost();

		host.load();
		httpTesting
			.expectOne(USER_URL)
			.flush(null, { status: 503, statusText: "Unavailable" });

		expectList(100, 0).flush([]);
	});

	it("goes back to 100 without skipping rows when the access expired", () => {
		signIn(account());
		const { fixture, host } = createHost();

		host.goTo(150);
		rejectPageSize(expectList(150, 150));
		fixture.detectChanges();
		const retry = expectList(100, 100);
		answerUser(FREE_ACCOUNT);
		fixture.detectChanges();
		retry.flush(["row 101"]);
		fixture.detectChanges();

		expect(host.rows()).toEqual(["row 101"]);
		expect(host.loader.failed()).toBe(false);
		expect(host.pager.limit()).toBe(100);
	});

	it("does not loop when the account still claims the access the API rejects", () => {
		signIn(account());
		const { fixture, host } = createHost();

		host.load();
		rejectPageSize(expectList(150, 0));
		answerUser(account());
		fixture.detectChanges();
		rejectPageSize(expectList(100, 0));
		fixture.detectChanges();

		expect(host.loader.failed()).toBe(true);
		host.load();
		expectList(100, 0).flush([]);
	});

	it("uses 150 again when the access comes back", () => {
		signIn(account());
		const { fixture, host } = createHost();
		host.load();
		rejectPageSize(expectList(150, 0));
		answerUser(FREE_ACCOUNT);
		expectList(100, 0).flush([]);
		fixture.detectChanges();

		signIn(account());
		fixture.detectChanges();

		expectList(150, 0).flush([]);
	});

	it.each([
		[account({ largePagesEnabled: false }), 150, 100, 100],
		[account({ largePagesEnabled: false }), 300, 100, 300]
	])(
		"reloads an open list on the page that holds its first row when the size shrinks",
		(user, offset, limit, expectedOffset) => {
			signIn(account());
			const { fixture, host } = createHost();
			host.goTo(offset);
			expectList(150, offset).flush([]);

			signIn(user);
			fixture.detectChanges();

			expectList(limit, expectedOffset).flush([]);
		}
	);

	it("moves to a valid page when the size grows", () => {
		signIn(account({ largePagesEnabled: false }));
		const { fixture, host } = createHost();
		host.goTo(200);
		expectList(100, 200).flush([]);

		signIn(account());
		fixture.detectChanges();

		expectList(150, 150).flush([]);
	});

	it("passes any other error through without retrying", () => {
		signIn(account());
		const { host } = createHost();

		host.load();
		expectList(150, 0).flush(null, {
			status: 500,
			statusText: "Server Error"
		});

		expect(host.loader.failed()).toBe(true);
		expect(host.pager.limit()).toBe(150);
	});
});
