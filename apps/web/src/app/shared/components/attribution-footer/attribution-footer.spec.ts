import "@testing-library/jest-dom/vitest";

import { provideRouter } from "@angular/router";
import { render, screen } from "@testing-library/angular";

import { environment } from "../../../../environments/environment";
import { AttributionFooter } from "./attribution-footer";

describe("AttributionFooter", () => {
	it("opens the landing in another tab without giving it access to the app", async () => {
		await render(AttributionFooter, { providers: [provideRouter([])] });

		const link = screen.getByRole("link", { name: "completr.app" });
		expect(link).toHaveAttribute("href", environment.landingUrl);
		expect(link).toHaveAttribute("target", "_blank");
		expect(link).toHaveAttribute("rel", "noopener noreferrer");
	});
});
