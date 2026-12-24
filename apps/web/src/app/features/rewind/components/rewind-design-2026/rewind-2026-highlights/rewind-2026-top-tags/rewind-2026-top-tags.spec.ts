import "@testing-library/jest-dom/vitest";

import { render, screen, within } from "@testing-library/angular";

import { type RewindTag } from "../../../../../../core/models/rewind.model";
import { Rewind2026TopTags } from "./rewind-2026-top-tags";

describe("Rewind2026TopTags", () => {
	const renderTags = (tags: RewindTag[], language: "en" | "es" = "en") =>
		render(Rewind2026TopTags, { inputs: { tags, language } });

	const entries = (listName: string) =>
		within(screen.getByRole("list", { name: listName }))
			.getAllByRole("listitem")
			.map(item => item.textContent?.trim());

	it("lists each tag with its games in the received order, without links", async () => {
		await renderTags([
			{ name: "cozy", count: 7 },
			{ name: "with friends", count: 1 }
		]);

		expect(entries("Top tags")).toEqual([
			"cozy 7 games",
			"with friends 1 game"
		]);
		expect(screen.queryByRole("link")).not.toBeInTheDocument();
	});

	it("translates the copy but never the tag", async () => {
		await renderTags(
			[
				{ name: "cozy", count: 7 },
				{ name: "with friends", count: 1 }
			],
			"es"
		);

		expect(entries("Tags más usados")).toEqual([
			"cozy 7 juegos",
			"with friends 1 juego"
		]);
	});

	it("shows long, emoji and markup-like names whole and as text", async () => {
		const names = ["x".repeat(40), "🎮".repeat(20), "<b>bold</b>"];
		await renderTags(names.map(name => ({ name, count: 2 })));

		for (const name of names) {
			expect(screen.getByText(name)).toHaveClass(
				"min-w-0",
				"wrap-anywhere"
			);
		}
	});
});
