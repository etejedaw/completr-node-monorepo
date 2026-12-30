import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { User } from "../../src/users/user.model";
import { api } from "../helpers/app.helper";
import { createUserWithSession } from "../helpers/auth.helper";
import { useTestDatabase } from "../helpers/database.helper";

useTestDatabase();

function patchMe(authorization: string, body: Record<string, unknown>) {
	return api()
		.patch("/users/me")
		.set("Authorization", authorization)
		.send(body);
}

async function storedPreference(userId: string) {
	const user = await User.findByPk(userId);
	return user?.compilationPromptsEnabled;
}

void describe("compilationPromptsEnabled preference", () => {
	void it("is on by default and comes in GET /users/me", async () => {
		const { authorization } = await createUserWithSession();

		const response = await api()
			.get("/users/me")
			.set("Authorization", authorization);

		assert.equal(response.status, 200);
		assert.equal(response.body.data.user.compilationPromptsEnabled, true);
	});

	void it("lets a free account turn it off and on, repeated requests included", async () => {
		const { user, authorization } = await createUserWithSession();

		for (const compilationPromptsEnabled of [false, false, true]) {
			const response = await patchMe(authorization, {
				compilationPromptsEnabled
			});
			assert.equal(response.status, 200);
			assert.equal(
				response.body.data.user.compilationPromptsEnabled,
				compilationPromptsEnabled
			);
			assert.equal(
				await storedPreference(user.id),
				compilationPromptsEnabled
			);
		}
	});

	void it("stays off when another field changes and only affects its owner", async () => {
		const { user, authorization } = await createUserWithSession();
		const { user: other } = await createUserWithSession();
		await patchMe(authorization, {
			compilationPromptsEnabled: false
		}).expect(200);

		const renamed = await patchMe(authorization, { name: "Renamed" });

		assert.equal(renamed.status, 200);
		assert.equal(renamed.body.data.user.compilationPromptsEnabled, false);
		assert.equal(await storedPreference(user.id), false);
		assert.equal(await storedPreference(other.id), true);
	});

	void it("rejects values that are not booleans", async () => {
		const { user, authorization } = await createUserWithSession();

		for (const compilationPromptsEnabled of ["false", 0, null, [], {}]) {
			const response = await patchMe(authorization, {
				compilationPromptsEnabled
			});
			assert.equal(response.status, 422);
		}
		assert.equal(await storedPreference(user.id), true);
	});
});
