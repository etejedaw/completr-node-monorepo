import "@testing-library/jest-dom/vitest";

import { provideRouter } from "@angular/router";
import { render, screen, within } from "@testing-library/angular";
import userEvent from "@testing-library/user-event";

import { type TagActivityTarget } from "../../../shared/components/tag-activity/tag-activity.model";
import { type PublicActivity } from "../public-profile.model";
import { ProfileActivity } from "./profile-activity";

function activity(id: string, overrides: Partial<PublicActivity> = {}) {
	return {
		id,
		type: "backlog_completed",
		createdAt: "2026-02-01T00:00:00.000Z",
		target: null,
		game: {
			type: "game",
			id: `g-${id}`,
			name: `Game ${id}`,
			code: id,
			backgroundUrl: null
		},
		...overrides
	} as PublicActivity;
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

describe("ProfileActivity", () => {
	function renderActivity(
		inputs: { activities: PublicActivity[]; deletable?: boolean },
		deleted = vi.fn()
	) {
		return render(ProfileActivity, {
			inputs,
			on: { deleted },
			providers: [provideRouter([])]
		});
	}

	it("lists the activities with a link to each game", async () => {
		await renderActivity({ activities: [activity("a1"), activity("a2")] });

		expect(await screen.findAllByRole("listitem")).toHaveLength(2);
		expect(
			screen.getAllByRole("link", { name: "Game a1" }).length
		).toBeGreaterThan(0);
	});

	it("offers no remove button to a visitor", async () => {
		await renderActivity({ activities: [activity("a1")] });

		expect(
			screen.queryByRole("button", { name: "Remove this activity" })
		).not.toBeInTheDocument();
	});

	it("emits the id of the activity whose remove button was pressed", async () => {
		const deleted = vi.fn();
		await renderActivity(
			{ activities: [activity("a1"), activity("a2")], deletable: true },
			deleted
		);

		await userEvent.click(
			screen.getAllByRole("button", { name: "Remove this activity" })[1]
		);

		expect(deleted).toHaveBeenCalledTimes(1);
		expect(deleted).toHaveBeenCalledWith("a2");
	});

	it("renders an empty list without failing when there is nothing to show", async () => {
		await renderActivity({ activities: [], deletable: true });

		expect(screen.queryAllByRole("listitem")).toHaveLength(0);
	});

	it("falls back to an icon when the activity has no game", async () => {
		await renderActivity({
			activities: [activity("a1", { game: null })]
		});

		expect(screen.getAllByRole("listitem")).toHaveLength(1);
	});

	it("shows a tag activity with its covers and one with a single game as a plain row", async () => {
		const { container } = await renderActivity({
			activities: [
				activity("many", {
					type: "games_tagged",
					game: null,
					target: tagTarget(7)
				}),
				activity("one", {
					type: "games_tagged",
					game: null,
					target: tagTarget(1)
				})
			]
		});

		const [many, one] = container.querySelectorAll("p");
		expect(many).toHaveTextContent("tagged 7 games as cozy");
		expect(one).toHaveTextContent("tagged Tagged 0 as cozy");
		const covers = screen.getByRole("list", {
			name: "Games tagged as cozy"
		});
		expect(within(covers).getAllByRole("link")).toHaveLength(5);
		expect(within(covers).getByText("and 2 more")).toBeInTheDocument();
		expect(
			screen.getAllByRole("link", { name: "cozy" })[0]
		).toHaveAttribute("href", "/tags/cozy-code");
	});
});
