import "@testing-library/jest-dom/vitest";

import { provideRouter } from "@angular/router";
import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type TagActivityTarget } from "../../../shared/components/tag-activity/tag-activity.model";
import { type FeedActivity } from "../feed.model";
import { FeedActivityItem } from "./feed-activity-item";

function activity(overrides: Partial<FeedActivity> = {}): FeedActivity {
	return {
		id: "a1",
		type: "backlog_completed",
		createdAt: "2026-05-01T10:30:00.000Z",
		user: {
			id: "u1",
			username: "ada",
			name: "Ada",
			avatarUrl: null
		},
		target: null,
		game: { type: "game", id: "g1", name: "Celeste", code: "celeste" },
		...overrides
	};
}

function tagTarget(gamesCount: number, name = "cozy"): TagActivityTarget {
	return {
		type: "tag",
		name,
		code: "cozy-code",
		gamesCount,
		games: Array.from({ length: Math.min(gamesCount, 5) }, (_, index) => ({
			id: `t${index}`,
			name: `Tagged ${index}`,
			code: `tagged-${index}`,
			coverUrl: null,
			backgroundUrl: null
		}))
	};
}

describe("FeedActivityItem", () => {
	async function renderItem(item: FeedActivity, isOwn = false) {
		return render(FeedActivityItem, {
			inputs: { activity: item, isOwn },
			providers: [provideRouter([])]
		});
	}

	it("links the actor and the game", async () => {
		await renderItem(activity());

		expect(screen.getByRole("link", { name: "Ada" })).toHaveAttribute(
			"href",
			"/user/ada"
		);
		expect(
			screen.getAllByRole("link", { name: "Celeste" })[0]
		).toHaveAttribute("href", "/games/celeste");
	});

	it("falls back to the username when the display name is empty", async () => {
		await renderItem(
			activity({
				user: { id: "u1", username: "ada", name: "", avatarUrl: null }
			})
		);

		expect(screen.getByRole("link", { name: "ada" })).toBeInTheDocument();
	});

	it("renders without actor or game when the data is missing", async () => {
		await renderItem(activity({ user: null, game: null }));

		expect(screen.queryByRole("link")).toBeNull();
	});

	it("shows the delete button only on own activity", async () => {
		const { rerender } = await renderItem(activity(), false);
		expect(
			screen.queryByRole("button", { name: "Remove this activity" })
		).toBeNull();

		await rerender({ inputs: { activity: activity(), isOwn: true } });
		expect(
			screen.getByRole("button", { name: "Remove this activity" })
		).toBeInTheDocument();
	});

	it("emits the id once per click, also on a double click", async () => {
		const deleted = vi.fn();
		await render(FeedActivityItem, {
			inputs: { activity: activity(), isOwn: true },
			on: { deleted },
			providers: [provideRouter([])]
		});

		await userEvent.dblClick(
			screen.getByRole("button", { name: "Remove this activity" })
		);

		expect(deleted).toHaveBeenCalledWith("a1");
	});

	function taggedActivity(gamesCount: number, name?: string) {
		return activity({
			type: "games_tagged",
			game: null,
			target: tagTarget(gamesCount, name)
		});
	}

	it("groups the tagged games with their covers and links the tag by its code", async () => {
		const { container } = await renderItem(taggedActivity(8));

		expect(container.querySelector("p")).toHaveTextContent(
			"Ada tagged 8 games as cozy"
		);
		expect(screen.getByRole("link", { name: "cozy" })).toHaveAttribute(
			"href",
			"/tags/cozy-code"
		);
		const covers = screen.getByRole("list", {
			name: "Games tagged as cozy"
		});
		expect(within(covers).getAllByRole("link")).toHaveLength(5);
		expect(
			within(covers).getByRole("link", { name: "Tagged 0" })
		).toHaveAttribute("href", "/games/tagged-0");
		expect(within(covers).getByText("and 3 more")).toBeInTheDocument();
	});

	it("does not announce more games when every cover is shown", async () => {
		await renderItem(taggedActivity(5));

		expect(screen.queryByText(/more/)).toBeNull();
	});

	it("names the game when only one was tagged, without a cover strip", async () => {
		const { container } = await renderItem(taggedActivity(1));

		expect(container.querySelector("p")).toHaveTextContent(
			"Ada tagged Tagged 0 as cozy"
		);
		expect(screen.queryByRole("list")).toBeNull();
	});

	it("keeps a long tag with emojis whole", async () => {
		const name = "🎮".repeat(20);
		await renderItem(taggedActivity(2, name));

		expect(screen.getByRole("link", { name })).toHaveTextContent(name);
	});
});
