import { HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { Subject } from "rxjs";

import { type User } from "../models";
import { AuthService } from "../services/auth";
import { rootRedirect } from "./root-redirect";

@Component({
	selector: "app-page-stub",
	template: "",
	changeDetection: ChangeDetectionStrategy.OnPush
})
class PageStub {}

describe("rootRedirect", () => {
	const user = signal<Partial<User> | null>(null);
	let token: string | null;
	let response: Subject<unknown>;
	const loadUser = vi.fn();
	let router: Router;

	beforeEach(() => {
		user.set(null);
		token = "t";
		response = new Subject();
		loadUser.mockReset().mockImplementation(() => response);
		TestBed.configureTestingModule({
			providers: [
				provideRouter([
					{ path: "", pathMatch: "full", redirectTo: rootRedirect },
					{ path: "feed", component: PageStub },
					{ path: "login", component: PageStub },
					{ path: "games", component: PageStub },
					{ path: "admin/users", component: PageStub }
				]),
				{
					provide: AuthService,
					useValue: { token: () => token, user, loadUser }
				}
			]
		});
		router = TestBed.inject(Router);
	});

	function answerWith(role: User["role"]) {
		user.set({ role });
		response.next({});
		response.complete();
	}

	it("shows the login to a visitor without asking for the user", async () => {
		token = null;

		await router.navigateByUrl("/");

		expect(router.url).toBe("/login");
		expect(loadUser).not.toHaveBeenCalled();
	});

	it.each([
		["admin", "/admin/users"],
		["moderator", "/feed"],
		["user", "/feed"]
	] as const)("sends a loaded %s to %s", async (role, home) => {
		user.set({ role });

		await router.navigateByUrl("/");

		expect(router.url).toBe(home);
		expect(loadUser).not.toHaveBeenCalled();
	});

	it("waits for the role instead of passing through the feed", async () => {
		const visited: string[] = [];
		router.events.subscribe(() => visited.push(router.url));

		const navigation = router.navigateByUrl("/");
		await vi.waitFor(() => expect(loadUser).toHaveBeenCalledTimes(1));
		expect(router.url).toBe("/");
		answerWith("admin");
		await navigation;

		expect(router.url).toBe("/admin/users");
		expect(visited).not.toContain("/feed");
	});

	it.each([0, 429, 500])(
		"falls back to the feed when the user fails to load with a %i",
		async status => {
			const navigation = router.navigateByUrl("/");
			await vi.waitFor(() => expect(loadUser).toHaveBeenCalled());
			response.error(new HttpErrorResponse({ status }));
			await navigation;

			expect(router.url).toBe("/feed");
		}
	);

	it("goes to the login when the session is rejected while loading", async () => {
		const navigation = router.navigateByUrl("/");
		await vi.waitFor(() => expect(loadUser).toHaveBeenCalled());
		token = null;
		response.error(new HttpErrorResponse({ status: 401 }));
		await navigation;

		expect(router.url).toBe("/login");
	});

	it("ignores a late answer when the user already went elsewhere", async () => {
		const abandoned = router.navigateByUrl("/");
		await vi.waitFor(() => expect(loadUser).toHaveBeenCalled());
		await router.navigateByUrl("/games");
		answerWith("admin");
		await abandoned;

		expect(router.url).toBe("/games");
	});
});
