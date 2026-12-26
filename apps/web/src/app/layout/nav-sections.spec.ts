import { primaryTabs, visibleNavSections } from "./nav-sections";

function headings(role: Parameters<typeof visibleNavSections>[0]) {
	return visibleNavSections(role).map(section => section.heading);
}

function tabRoutes(role: Parameters<typeof primaryTabs>[0]) {
	return primaryTabs(role).map(tab => tab.route);
}

describe("navigation by role", () => {
	it("gives an admin only Admin, Discover and More, in that order", () => {
		expect(headings("admin")).toEqual(["Admin", "Discover", "More"]);
	});

	it("keeps the full menu for a moderator", () => {
		expect(headings("moderator")).toEqual([
			null,
			"Library",
			"Discover",
			"Moderator",
			"More"
		]);
	});

	it.each(["user", "premium", undefined] as const)(
		"hides the admin section from %s",
		role => {
			expect(headings(role)).toEqual([
				null,
				"Library",
				"Discover",
				"More"
			]);
		}
	);

	it("gives each role its own bottom tabs", () => {
		expect(tabRoutes("admin")).toEqual([
			"/admin/users",
			"/admin/games",
			"/admin/reports",
			"/games"
		]);
		for (const role of ["moderator", "premium", "user", undefined] as const)
			expect(tabRoutes(role)).toEqual([
				"/feed",
				"/backlog",
				"/queue",
				"/games"
			]);
	});
});
