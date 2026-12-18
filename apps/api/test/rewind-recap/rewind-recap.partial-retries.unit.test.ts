import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ServiceError } from "../../src/common/errors/service-error";
import { IaProvider } from "../../src/ia/ia.provider";
import { type RewindAiRecap } from "../../src/rewind/rewind.interface";
import { buildRewindRecapInstructions } from "../../src/rewind-recap/rewind-recap.prompt";
import { RewindAiRecapSchema } from "../../src/rewind-recap/schemas/rewind-ai-recap.schema";
import { ScriptedIaModel } from "../ia/scripted-ia-model";
import { captureRejection } from "../unit-helpers/mocks";

const REQUEST = {
	instructions: buildRewindRecapInstructions("en"),
	content: '{"games":{"rows":[]}}',
	schemaName: "rewind_ai_recap",
	maxTokens: 3000,
	temperature: 0.5,
	timeoutMs: 25_000
};

const GOOD_RECAP: RewindAiRecap = {
	headline: "Your cozy year",
	summary: "You played a lot.\n\nYou finished more.",
	insights: [
		{ kind: "genre-pattern", title: "Cozy", body: "Farming games." },
		{ kind: "long-vs-short", title: "Short", body: "Under 10 hours." },
		{ kind: "platform-habit", title: "Switch", body: "All on Switch." }
	],
	funFact: "Two games in one day.",
	nextYearChallenge: "Finish a long one."
};

const OVERSIZED_SUMMARY = "s".repeat(900);

const OVERSIZED_INSIGHTS = GOOD_RECAP.insights.map((insight, index) =>
	index === 2 ? { ...insight, title: "t".repeat(60) } : insight
);

function generate(model: ScriptedIaModel) {
	return new IaProvider(model).generateJson(RewindAiRecapSchema, REQUEST);
}

function failuresOf(error: unknown): string[] {
	assert.ok(error instanceof ServiceError);
	assert.equal(error.code, "IA_INVALID_OUTPUT");
	return (error.serviceError.raw as { failures: string[] }).failures;
}

void describe("rewind recap generation with partial retries", () => {
	void it("recovers the 18 Dec case: summary and insights retried alone, the other fields kept", async () => {
		const model = new ScriptedIaModel([
			{
				...GOOD_RECAP,
				summary: OVERSIZED_SUMMARY,
				insights: OVERSIZED_INSIGHTS
			},
			{ summary: GOOD_RECAP.summary, insights: GOOD_RECAP.insights }
		]);

		const recap = await generate(model);

		assert.deepEqual(recap, GOOD_RECAP);
		assert.equal(model.requests.length, 2);
		assert.deepEqual(model.requestedFields(1), ["summary", "insights"]);
		const correction = model.correction(1);
		assert.match(
			correction,
			/summary has 900 characters and the maximum is 820/
		);
		assert.match(
			correction,
			/summary paragraph 1 has 900 characters and the maximum is 400/
		);
		assert.match(
			correction,
			/insights\.2\.title has 60 characters and the maximum is 50/
		);
		assert.doesNotMatch(correction, /funFact|headline/);
	});

	void it("does not let a corrected field break the one that was fine, as it did on 18 Dec", async () => {
		const model = new ScriptedIaModel([
			{
				...GOOD_RECAP,
				summary: OVERSIZED_SUMMARY,
				funFact: "f".repeat(250)
			},
			{
				summary: GOOD_RECAP.summary,
				funFact: GOOD_RECAP.funFact,
				headline: "h".repeat(300)
			}
		]);

		const recap = await generate(model);

		assert.deepEqual(recap, GOOD_RECAP);
		assert.deepEqual(model.requestedFields(1), ["summary", "funFact"]);
	});

	void it("names each paragraph that exceeds its maximum", async () => {
		const model = new ScriptedIaModel([
			{
				...GOOD_RECAP,
				summary: `${"a".repeat(300)}\n\n${"b".repeat(410)}`
			},
			{ summary: GOOD_RECAP.summary }
		]);

		await generate(model);

		const correction = model.correction(1);
		assert.match(
			correction,
			/summary paragraph 2 has 410 characters and the maximum is 400/
		);
		assert.doesNotMatch(correction, /summary paragraph 1/);
	});

	void it("reports a summary with too many paragraphs", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_RECAP, summary: "a\n\nb\n\nc" },
			{ summary: GOOD_RECAP.summary }
		]);

		await generate(model);

		assert.match(
			model.correction(1),
			/summary has 3 paragraphs and the maximum is 2/
		);
	});

	void it("fails the 16 Dec case after three attempts, retrying only the summary", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_RECAP, summary: OVERSIZED_SUMMARY },
			{ summary: "s".repeat(930) },
			{ summary: "s".repeat(870) }
		]);

		const error = await captureRejection(generate(model));

		assert.equal(model.requests.length, 3);
		assert.deepEqual(model.requestedFields(1), ["summary"]);
		assert.deepEqual(model.requestedFields(2), ["summary"]);
		const failures = failuresOf(error);
		assert.equal(failures.length, 3);
		assert.ok(
			failures.every(failure =>
				failure.startsWith("output does not match the schema: summary")
			)
		);
		assert.match(model.correction(2), /summary has 930 characters/);
		assert.equal(
			model.requests[2]?.turns?.filter(turn => turn.role === "assistant")
				.length,
			2
		);
	});

	void it("does not put recap text in the failures", async () => {
		const model = new ScriptedIaModel([
			{
				...GOOD_RECAP,
				summary: `confidential note about the owner ${OVERSIZED_SUMMARY}`
			}
		]);

		const error = await captureRejection(generate(model));

		assert.doesNotMatch(failuresOf(error).join("|"), /confidential/);
	});

	void it("recovers from a truncated reply and keeps repeated insight kinds as a rejected field", async () => {
		const duplicatedKinds = GOOD_RECAP.insights.map(insight => ({
			...insight,
			kind: "genre-pattern"
		}));
		const model = new ScriptedIaModel([
			{ text: '{"headline": "Your coz', truncated: true },
			{ ...GOOD_RECAP, insights: duplicatedKinds },
			{ insights: GOOD_RECAP.insights }
		]);

		const recap = await generate(model);

		assert.deepEqual(recap, GOOD_RECAP);
		assert.deepEqual(model.requestedFields(2), ["insights"]);
		assert.match(
			model.correction(2),
			/insights: insight kinds must not repeat/
		);
	});

	void it("rejects with IA_INVALID_OUTPUT when a retry answers with prose and then a wrong type", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_RECAP, summary: OVERSIZED_SUMMARY },
			"sorry, here is your recap",
			{ summary: 42 }
		]);

		const error = await captureRejection(generate(model));

		assert.deepEqual(failuresOf(error).slice(0, 2), [
			"output does not match the schema: summary has 900 characters and the maximum is 820, so aim for 615; summary: summary paragraph 1 has 900 characters and the maximum is 400, so aim for 280",
			"output is not valid JSON"
		]);
		assert.match(
			model.correction(2),
			/rejected because output is not valid JSON/
		);
	});
});
