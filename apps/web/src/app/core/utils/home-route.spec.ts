import { type UserRole } from "../models/user.model";
import { homeLinkFor, homeRouteFor } from "./home-route";

describe("home route", () => {
	it("sends an admin to the user administration whatever the member home is", () => {
		expect(homeRouteFor("admin")).toBe("/admin/users");
		expect(homeRouteFor("admin", "/backlog")).toBe("/admin/users");
	});

	it.each<UserRole | undefined>(["user", "premium", "moderator", undefined])(
		"keeps the member home for %s",
		role => {
			expect(homeRouteFor(role)).toBe("/feed");
			expect(homeRouteFor(role, "/backlog")).toBe("/backlog");
		}
	);

	it("links to the root while the role is unknown", () => {
		expect(homeLinkFor(undefined)).toBe("/");
		expect(homeLinkFor("moderator")).toBe("/feed");
		expect(homeLinkFor("admin")).toBe("/admin/users");
	});
});
