import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";

const PROBE_SCRIPT = `
const { errorHandlerMiddleware } = require("./src/common/middlewares/error-handler.middleware");
const { ServiceError } = require("./src/common/errors/service-error");
const retryAt = "2026-12-19T10:30:00.000Z";
const serviceErrors = {
	dailyLimit: new ServiceError("REWIND_AI_RECAP_DAILY_LIMIT", { service: "Rewind Service", raw: undefined, retryAt }),
	dailyLimitWithoutRetryAt: new ServiceError("REWIND_AI_RECAP_DAILY_LIMIT", { service: "Rewind Service", raw: undefined }),
	otherRewindError: new ServiceError("REWIND_REGENERATION_LIMIT", { service: "Rewind Service", raw: undefined, retryAt })
};
const respond = error => {
	let captured;
	const response = { status(code) { captured = { status: code }; return response; }, json(body) { captured.body = body; return response; } };
	errorHandlerMiddleware(error, { originalUrl: "/users/me/rewinds/2026", locals: { correlationId: "cid" } }, response, () => {});
	return captured;
};
console.log("PROBE:" + JSON.stringify(Object.fromEntries(Object.entries(serviceErrors).map(([name, error]) => [name, respond(error)]))));
`;

interface ProbedResponse {
	status: number;
	body: Record<string, unknown>;
}

function probe(nodeEnv: string) {
	const result = spawnSync(
		process.execPath,
		["-r", "ts-node/register", "-e", PROBE_SCRIPT],
		{
			cwd: process.cwd(),
			env: {
				PATH: process.env.PATH,
				NODE_ENV: nodeEnv,
				ACCESS_TOKEN_SECRET: "x".repeat(40),
				COOKIE_SECURE: "true",
				PG_PASSWORD: "not-the-development-password"
			},
			encoding: "utf8"
		}
	);
	assert.equal(result.status, 0, result.stderr);
	const line = result.stdout
		.split("\n")
		.find(candidate => candidate.startsWith("PROBE:"));
	return JSON.parse(line?.slice("PROBE:".length) ?? "") as Record<
		"dailyLimit" | "dailyLimitWithoutRetryAt" | "otherRewindError",
		ProbedResponse
	>;
}

void describe("retryAt in the REWIND_AI_RECAP_DAILY_LIMIT response", () => {
	for (const nodeEnv of ["prod", "dev"]) {
		void it(`is a first-level ISO field in NODE_ENV=${nodeEnv}`, () => {
			const { dailyLimit } = probe(nodeEnv);

			assert.equal(dailyLimit.status, 429);
			assert.equal(dailyLimit.body.type, "REWIND_AI_RECAP_DAILY_LIMIT");
			assert.equal(dailyLimit.body.retryAt, "2026-12-19T10:30:00.000Z");
			assert.equal(
				dailyLimit.body.title,
				"You reached the AI recap limit"
			);
		});

		void it(`is omitted when the limit error has none in NODE_ENV=${nodeEnv}`, () => {
			const { dailyLimitWithoutRetryAt } = probe(nodeEnv);

			assert.equal(dailyLimitWithoutRetryAt.status, 429);
			assert.equal("retryAt" in dailyLimitWithoutRetryAt.body, false);
		});

		void it(`is not added to other Rewind errors in NODE_ENV=${nodeEnv}`, () => {
			const { otherRewindError } = probe(nodeEnv);

			assert.equal(otherRewindError.status, 409);
			assert.equal("retryAt" in otherRewindError.body, false);
		});
	}

	void it("keeps hiding the context in production", () => {
		assert.equal("context" in probe("prod").dailyLimit.body, false);
		assert.equal("context" in probe("dev").dailyLimit.body, true);
	});
});
