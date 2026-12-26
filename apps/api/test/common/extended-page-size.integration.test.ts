import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	MAX_OWN_LIST_PAGE_SIZE,
	MAX_PAGE_SIZE
} from "../../src/common/constants/pagination.constants";
import { PremiumGrant } from "../../src/premium-access/premium-grant.model";
import { User } from "../../src/users/user.model";
import { Wishlist } from "../../src/wishlist/wishlist.model";
import { api } from "../helpers/app.helper";
import { createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";
import { createGame } from "../helpers/factories.helper";

const FAR_FUTURE = new Date("2099-01-01T00:00:00.000Z");
const PAST = new Date("2020-01-01T00:00:00.000Z");

const OWN_LISTS = [
	"backlog",
	"queue",
	"game-shelf",
	"wishlist",
	"favorites",
	"platinums",
	"saved-filters"
];
const PUBLIC_LISTS = [
	"backlog",
	"queue",
	"game-shelf",
	"wishlist",
	"favorites",
	"platinums"
];

useTestDatabase();

function getAs(
	path: string,
	authorization: string,
	query: Record<string, unknown>
) {
	return api().get(path).query(query).set("Authorization", authorization);
}

function patchMe(authorization: string, body: Record<string, unknown>) {
	return api()
		.patch("/users/me")
		.set("Authorization", authorization)
		.send(body);
}

function grantLargePages(userId: string, expiresAt: Date | null = FAR_FUTURE) {
	return PremiumGrant.create({
		userId,
		feature: "pagination.extended",
		expiresAt
	});
}

void describe("page size of the own lists", () => {
	for (const list of OWN_LISTS) {
		const path = `/users/me/${list}`;

		void it(`${path} serves up to 150 rows only with access`, async () => {
			const free = await createUserWithSession();
			const premium = await createUserWithSession("premium");
			const gifted = await createUserWithSession();
			await grantLargePages(gifted.user.id);

			for (const { authorization } of [free, premium, gifted]) {
				const response = await getAs(path, authorization, {
					limit: MAX_PAGE_SIZE
				});
				assert.equal(response.status, 200);
			}
			for (const { authorization } of [premium, gifted]) {
				const response = await getAs(path, authorization, {
					limit: MAX_OWN_LIST_PAGE_SIZE
				});
				assert.equal(response.status, 200);
			}
			for (const limit of [MAX_PAGE_SIZE + 1, MAX_OWN_LIST_PAGE_SIZE]) {
				const response = await getAs(path, free.authorization, {
					limit
				});
				assert.equal(response.status, 402);
				assert.equal(response.body.type, "PAGE_SIZE_PREMIUM");
			}
		});

		void it(`${path} rejects garbage limits even with access`, async () => {
			const { authorization } = await createUserWithSession("premium");

			for (const limit of ["151", "0", "-1", "1.5", "lots", ""]) {
				const response = await getAs(path, authorization, { limit });
				assert.equal(response.status, 422, `limit=${limit}`);
				assert.equal(response.body.type, "COMMON_SCHEMA_INVALID");
			}
			const repeated = await api()
				.get(`${path}?limit=150&limit=100`)
				.set("Authorization", authorization);
			assert.equal(repeated.status, 422);
		});
	}

	void it("returns the 150 rows of the page and the rest on the next one", async () => {
		const { user, authorization } = await createUserWithSession("premium");
		const games = [];
		for (let index = 0; index < MAX_OWN_LIST_PAGE_SIZE + 5; index++)
			games.push(await createGame());
		await Wishlist.bulkCreate(
			games.map((game, index) => ({
				userId: user.id,
				gameId: game.id,
				position: index + 1
			}))
		);

		const first = await getAs("/users/me/wishlist", authorization, {
			limit: MAX_OWN_LIST_PAGE_SIZE
		});
		const second = await getAs("/users/me/wishlist", authorization, {
			limit: MAX_OWN_LIST_PAGE_SIZE,
			offset: MAX_OWN_LIST_PAGE_SIZE
		});

		assert.equal(first.body.data.wishlist.length, MAX_OWN_LIST_PAGE_SIZE);
		assert.equal(second.body.data.wishlist.length, 5);
		const ids = [
			...first.body.data.wishlist,
			...second.body.data.wishlist
		].map((entry: { id: string }) => entry.id);
		assert.equal(new Set(ids).size, games.length);
	});

	void it("stops serving large pages as soon as the grant expires", async () => {
		const { user, authorization } = await createUserWithSession();
		const grant = await grantLargePages(user.id);
		const query = { limit: MAX_OWN_LIST_PAGE_SIZE };

		const before = await getAs("/users/me/queue", authorization, query);
		await grant.update({ expiresAt: PAST });
		const after = await getAs("/users/me/queue", authorization, query);

		assert.equal(before.status, 200);
		assert.equal(after.status, 402);
		assert.equal(after.body.type, "PAGE_SIZE_PREMIUM");
	});
});

void describe("page size of the public lists", () => {
	for (const list of PUBLIC_LISTS) {
		void it(`keeps 100 as the maximum of /users/:username/${list}, even for a premium owner`, async () => {
			const { user, authorization } =
				await createUserWithSession("premium");
			const path = `/users/${user.username}/${list}`;

			const allowed = await getAs(path, authorization, {
				limit: MAX_PAGE_SIZE
			});
			const rejected = await getAs(path, authorization, {
				limit: MAX_PAGE_SIZE + 1
			});

			assert.equal(allowed.status, 200);
			assert.equal(rejected.status, 422);
			assert.equal(rejected.body.type, "COMMON_SCHEMA_INVALID");
		});
	}
});

void describe("largePagesEnabled preference", () => {
	async function storedPreference(userId: string) {
		const user = await User.findByPk(userId);
		return user?.largePagesEnabled;
	}

	void it("is on by default and comes in GET /users/me", async () => {
		const { authorization } = await createUserWithSession();

		const response = await getAs("/users/me", authorization, {});

		assert.equal(response.status, 200);
		assert.equal(response.body.data.user.largePagesEnabled, true);
	});

	void it("lets an account with access turn it off and on", async () => {
		const { user, authorization } = await createUserWithSession();
		await grantLargePages(user.id);

		for (const largePagesEnabled of [false, false, true]) {
			const response = await patchMe(authorization, {
				largePagesEnabled
			});
			assert.equal(response.status, 200);
			assert.equal(
				response.body.data.user.largePagesEnabled,
				largePagesEnabled
			);
			assert.equal(await storedPreference(user.id), largePagesEnabled);
		}
	});

	void it("rejects the change without access and writes none of the other fields", async () => {
		const { user, authorization } = await createUserWithSession();

		for (const largePagesEnabled of [true, false]) {
			const response = await patchMe(authorization, {
				largePagesEnabled,
				name: "Should not stick"
			});
			assert.equal(response.status, 403);
			assert.equal(response.body.type, "USER_LARGE_PAGES_FORBIDDEN");
		}

		const stored = await User.findByPk(user.id);
		assert.equal(stored?.largePagesEnabled, true);
		assert.notEqual(stored?.name, "Should not stick");
	});

	void it("keeps the stored value when the access ends", async () => {
		const { user, authorization } = await createUserWithSession();
		const grant = await grantLargePages(user.id);
		await patchMe(authorization, { largePagesEnabled: false }).expect(200);

		await grant.update({ expiresAt: PAST });
		const renamed = await patchMe(authorization, { name: "Renamed" });

		assert.equal(renamed.status, 200);
		assert.equal(renamed.body.data.user.largePagesEnabled, false);
		assert.equal(await storedPreference(user.id), false);
	});

	void it("rejects values that are not booleans", async () => {
		const { authorization } = await createUserWithSession("premium");

		for (const largePagesEnabled of ["false", 0, null, [], {}]) {
			const response = await patchMe(authorization, {
				largePagesEnabled
			});
			assert.equal(response.status, 422);
		}
	});
});
