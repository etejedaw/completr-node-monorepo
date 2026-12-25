import "@testing-library/jest-dom/vitest";

import { provideRouter } from "@angular/router";
import { render, screen, within } from "@testing-library/angular";

import { type PublicFavoriteTag } from "../public-profile.model";
import { ProfileFavoriteTags } from "./profile-favorite-tags";

function favorite(
	tag: string,
	overrides: Partial<PublicFavoriteTag> = {}
): PublicFavoriteTag {
	return {
		tag,
		code: tag,
		icon: null,
		color: null,
		description: null,
		total: 0,
		games: [],
		...overrides
	};
}

function game(id: string, coverUrl?: string) {
	return { id, code: id, title: `Game ${id}`, coverUrl, ratio: null };
}

async function renderTags(tags: PublicFavoriteTag[]) {
	await render(ProfileFavoriteTags, {
		inputs: { username: "ada", tags },
		providers: [provideRouter([])]
	});
}

const row = (name: RegExp) => screen.getByRole("link", { name });

describe("ProfileFavoriteTags", () => {
	it("shows each favorite with its own icon and color, or the tag icon in the brand color", async () => {
		await renderTags([
			favorite("co-op 🎮", {
				code: "co-op",
				icon: "sports_esports",
				color: "purple"
			}),
			favorite("cozy")
		]);

		const coop = row(/co-op/);
		const coopIcon = coop.querySelector("app-tag-icon") as HTMLElement;
		expect(coopIcon).toHaveTextContent("sports_esports");
		expect(coopIcon.style.color).toBe("var(--color-view-purple)");
		expect(coop).toHaveAttribute("href", "/user/ada/tags/co-op");

		const cozyIcon = row(/cozy/).querySelector(
			"app-tag-icon"
		) as HTMLElement;
		expect(cozyIcon).toHaveTextContent("label");
		expect(cozyIcon.style.color).toBe("var(--color-brand)");
	});

	it("shows the description, the total and the covers of the previewed games", async () => {
		await renderTags([
			favorite("cozy", {
				description: "For rainy sundays",
				total: 31,
				games: [game("g1", "https://img.test/g1.jpg"), game("g2")]
			}),
			favorite("speedruns", { total: 1, games: [game("g3")] })
		]);

		const cozy = row(/cozy/);
		expect(within(cozy).getByText("For rainy sundays")).toBeVisible();
		expect(cozy).toHaveTextContent("31 games");
		expect(cozy.querySelectorAll("app-game-poster")).toHaveLength(2);
		expect(row(/speedruns/)).toHaveTextContent(/1 game(?!s)/);
	});

	it("names the link without reading out every cover", async () => {
		await renderTags([favorite("cozy", { total: 1, games: [game("g1")] })]);

		expect(row(/cozy/)).not.toHaveAccessibleName(/Game g1/);
	});

	it("says a favorite has no games instead of leaving a gap", async () => {
		await renderTags([favorite("speedruns")]);

		const speedruns = row(/speedruns/);
		expect(speedruns).toHaveTextContent("No games yet");
		expect(
			speedruns.querySelector("app-game-poster")
		).not.toBeInTheDocument();
	});
});
