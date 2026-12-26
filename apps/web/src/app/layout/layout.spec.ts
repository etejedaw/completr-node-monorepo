import "@testing-library/jest-dom/vitest";

import { HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { fireEvent, render, screen, within } from "@testing-library/angular";
import { defer, Subject, throwError } from "rxjs";

import { AuthService } from "../core/services/auth";
import { OnboardingService } from "../core/services/onboarding";
import { ToastService } from "../core/services/toast";
import { Layout } from "./layout";

@Component({
	selector: "app-page-stub",
	template: `<h1>Page</h1>`,
	changeDetection: ChangeDetectionStrategy.OnPush
})
class PageStub {}

describe("Layout", () => {
	const user = signal<{ username: string; role: string } | null>(null);
	let loadUser$: Subject<unknown>;
	const loadUser = vi.fn();
	const logout = vi.fn();
	const warning = vi.spyOn(ToastService.prototype, "warning");
	const maybeStartOnboarding = vi.spyOn(
		OnboardingService.prototype,
		"maybeStartForFirstTime"
	);

	async function renderLayout() {
		return render(Layout, {
			providers: [
				provideRouter([
					{ path: "feed", component: PageStub },
					{ path: "games", component: PageStub },
					{ path: "admin/users", component: PageStub }
				]),
				{
					provide: AuthService,
					useValue: {
						user,
						isPremium: signal(false),
						loadUser,
						logout
					}
				}
			]
		});
	}

	function failLoadWith(status: number) {
		loadUser$.error(new HttpErrorResponse({ status }));
	}

	beforeEach(() => {
		vi.useFakeTimers({
			toFake: ["setTimeout", "setInterval", "clearInterval"]
		});
		localStorage.clear();
		user.set(null);
		loadUser$ = new Subject();
		loadUser.mockReset().mockImplementation(() => loadUser$);
		logout.mockReset();
		warning.mockReset().mockImplementation(() => undefined);
		maybeStartOnboarding.mockReset().mockImplementation(() => undefined);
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
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("starts the onboarding once the user loads", async () => {
		await renderLayout();

		user.set({ username: "ada", role: "user" });
		loadUser$.next({});
		loadUser$.complete();

		expect(maybeStartOnboarding).toHaveBeenCalledTimes(1);
		expect(warning).not.toHaveBeenCalled();
	});

	it("does not fetch the user again when it is already loaded", async () => {
		user.set({ username: "ada", role: "user" });
		await renderLayout();

		expect(loadUser).not.toHaveBeenCalled();
		expect(maybeStartOnboarding).toHaveBeenCalledTimes(1);
	});

	it("retries server errors twice and then warns the user", async () => {
		let attempts = 0;
		loadUser.mockImplementation(() =>
			defer(() => {
				attempts += 1;
				return throwError(
					() => new HttpErrorResponse({ status: 500 + attempts })
				);
			})
		);
		await renderLayout();
		expect(attempts).toBe(1);

		await vi.advanceTimersByTimeAsync(1500);
		expect(attempts).toBe(2);
		expect(warning).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1500);
		expect(attempts).toBe(3);
		expect(warning).toHaveBeenCalledTimes(1);
	});

	it("does not retry a client error and warns right away", async () => {
		await renderLayout();

		failLoadWith(404);

		expect(loadUser).toHaveBeenCalledTimes(1);
		expect(warning).toHaveBeenCalledWith(
			expect.stringContaining("couldn't load your account")
		);
	});

	it("stops reacting to navigation once destroyed", async () => {
		const { fixture } = await renderLayout();
		const router = TestBed.inject(Router);

		fixture.destroy();
		await router.navigateByUrl("/games");

		expect(() => fixture.destroy()).not.toThrow();
	});

	it("opens the search with the slash key outside text fields and ignores it while typing", async () => {
		await renderLayout();

		const field = document.createElement("input");
		document.body.appendChild(field);
		fireEvent.keyDown(field, { key: "/" });
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		field.remove();

		fireEvent.keyDown(document.body, { key: "/" });
		expect(await screen.findByRole("dialog")).toBeInTheDocument();
	});

	it("offers the skip link before the sidebar and lands it on the main content", async () => {
		const { container } = await renderLayout();
		const skipLink = screen.getByRole("link", { name: "Skip to content" });

		expect(container.querySelector("a")).toBe(skipLink);
		fireEvent.click(skipLink);
		expect(screen.getByRole("main")).toHaveFocus();
	});

	it("blurs the header on scroll and opens the next page at the top", async () => {
		const { container } = await renderLayout();
		const router = TestBed.inject(Router);
		const main = screen.getByRole("main");
		const header = container.querySelector("main > header") as HTMLElement;
		await router.navigateByUrl("/feed");

		main.scrollTop = 900;
		fireEvent.scroll(main);
		expect(header).toHaveClass("backdrop-blur-xl");

		await router.navigateByUrl("/games");
		expect(main.scrollTop).toBe(0);
	});

	function linkNames(container: HTMLElement) {
		return within(container)
			.getAllByRole("link")
			.map(link => link.getAttribute("href"));
	}

	it("gives an admin their own tabs, home and More sheet without repeating entries", async () => {
		user.set({ username: "root", role: "admin" });
		const { fixture } = await renderLayout();
		const tabs = screen.getByRole("navigation", { name: "Primary" });

		expect(linkNames(tabs)).toEqual([
			"/admin/users",
			"/admin/games",
			"/admin/reports",
			"/games"
		]);
		for (const logo of screen.getAllByRole("link", {
			name: "Completr home"
		}))
			expect(logo).toHaveAttribute("href", "/admin/users");
		expect(maybeStartOnboarding).not.toHaveBeenCalled();

		const more = within(tabs).getByRole("button", { name: "More" });
		fireEvent.click(more);
		fireEvent.click(more);
		fixture.detectChanges();
		const sheetLinks = linkNames(
			screen.getByRole("dialog", { name: "Menu" })
		);

		for (const route of [...linkNames(tabs), "/feed", "/backlog", "/queue"])
			expect(sheetLinks).not.toContain(route);
		expect(sheetLinks).toContain("/admin/franchises");
		expect(sheetLinks).toContain("/users");
	});

	it("swaps to the admin navigation when the role arrives late", async () => {
		const { fixture } = await renderLayout();
		const [logo] = screen.getAllByRole("link", { name: "Completr home" });
		expect(logo).toHaveAttribute("href", "/");

		user.set({ username: "root", role: "admin" });
		loadUser$.next({});
		loadUser$.complete();
		fixture.detectChanges();

		expect(logo).toHaveAttribute("href", "/admin/users");
		expect(maybeStartOnboarding).not.toHaveBeenCalled();
		expect(
			fixture.nativeElement.querySelector('a[href="/feed"]')
		).toBeNull();
	});

	it("keeps the member navigation for a moderator", async () => {
		user.set({ username: "mod", role: "moderator" });
		await renderLayout();

		expect(
			linkNames(screen.getByRole("navigation", { name: "Primary" }))
		).toEqual(["/feed", "/backlog", "/queue", "/games"]);
		expect(maybeStartOnboarding).toHaveBeenCalledTimes(1);
	});

	it("remembers the collapsed sidebar", async () => {
		localStorage.setItem("completr.sidebar.collapsed", "1");
		const { fixture } = await renderLayout();

		expect(fixture.nativeElement.querySelector("aside")).toHaveClass(
			"w-[4.75rem]"
		);
	});

	it("keeps working when storage is unavailable", async () => {
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new Error("blocked");
		});

		await expect(renderLayout()).resolves.toBeDefined();
	});
});
