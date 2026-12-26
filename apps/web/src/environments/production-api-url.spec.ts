import { productionApiUrl } from "./production-api-url";

describe("productionApiUrl", () => {
	it("uses the etejeda.dev API on its own domain", () => {
		expect(productionApiUrl("completr.etejeda.dev")).toBe(
			"https://completr-backend.app.etejeda.dev"
		);
	});

	it("uses the completr.app API anywhere else", () => {
		for (const hostname of [
			"web.completr.app",
			"localhost",
			"evil-etejeda.dev",
			"etejeda.dev.evil.test",
			""
		]) {
			expect(productionApiUrl(hostname)).toBe("https://api.completr.app");
		}
	});
});
