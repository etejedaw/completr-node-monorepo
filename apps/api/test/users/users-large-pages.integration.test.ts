import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PremiumGrant } from "../../src/premium-access/premium-grant.model";
import { User } from "../../src/users/user.model";
import { api } from "../helpers/app.helper";
import { createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";

const FAR_FUTURE = new Date("2099-01-01T00:00:00.000Z");
const PAST = new Date("2020-01-01T00:00:00.000Z");

useTestDatabase();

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

void describe("largePagesEnabled preference", () => {
	async function storedPreference(userId: string) {
		const user = await User.findByPk(userId);
		return user?.largePagesEnabled;
	}

	void it("is on by default and comes in GET /users/me", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get("/users/me")
			.set("Authorization", authorization);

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
