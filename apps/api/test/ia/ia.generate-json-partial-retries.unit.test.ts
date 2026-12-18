import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";

import z from "zod";

import { ServiceError } from "../../src/common/errors/service-error";
import { IaProvider } from "../../src/ia/ia.provider";
import { captureRejection } from "../unit-helpers/mocks";
import { ScriptedIaModel } from "./scripted-ia-model";

const NoteSchema = z
	.object({
		summary: z.string().trim().min(1).max(20),
		items: z
			.array(
				z
					.object({
						title: z.string().trim().min(1).max(5),
						kind: z.enum(["a", "b", "c"])
					})
					.strict()
			)
			.length(3),
		fact: z.string().trim().min(1).max(10)
	})
	.strict()
	.refine(note => !note.summary.includes(note.fact), {
		message: "fact must not repeat inside the summary"
	});

const REQUEST = {
	instructions: "Write a note.",
	content: "Played 3 games.",
	schemaName: "note"
};

const GOOD_ITEMS = [
	{ title: "one", kind: "a" },
	{ title: "two", kind: "b" },
	{ title: "three", kind: "c" }
];

const GOOD_NOTE = { summary: "short summary", items: GOOD_ITEMS, fact: "fact" };

function providerOver(model: ScriptedIaModel) {
	return new IaProvider(model);
}

function failuresOf(error: unknown): string[] {
	assert.ok(error instanceof ServiceError);
	assert.equal(error.code, "IA_INVALID_OUTPUT");
	return (error.serviceError.raw as { failures: string[] }).failures;
}

afterEach(() => {
	mock.timers.reset();
});

void describe("generateJson partial retries", () => {
	void it("asks only for the rejected fields and merges them with the accepted ones", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, summary: "x".repeat(30) },
			{ summary: "fixed summary" }
		]);

		const note = await providerOver(model).generateJson(
			NoteSchema,
			REQUEST
		);

		assert.deepEqual(note, { ...GOOD_NOTE, summary: "fixed summary" });
		assert.equal(model.requests.length, 2);
		assert.deepEqual(model.requestedFields(1), ["summary"]);
		assert.match(
			model.correction(1),
			/summary has 30 characters and the maximum is 20/
		);
		assert.match(model.correction(1), /only these fields: summary/);
	});

	void it("keeps instructions and content untouched and replays the conversation", async () => {
		const first = { ...GOOD_NOTE, summary: "x".repeat(30) };
		const second = { summary: "y".repeat(25) };
		const model = new ScriptedIaModel([first, second, GOOD_NOTE]);

		await providerOver(model).generateJson(NoteSchema, REQUEST);

		for (const request of model.requests) {
			assert.equal(request.instructions, REQUEST.instructions);
			assert.equal(request.content, REQUEST.content);
		}
		assert.equal(model.requests[0]?.turns?.length ?? 0, 0);
		assert.equal(model.requests[1]?.turns?.length, 2);
		assert.equal(model.requests[2]?.turns?.length, 4);
		const thirdTurns = model.requests[2]?.turns ?? [];
		assert.deepEqual(
			thirdTurns.map(turn => turn.role),
			["assistant", "user", "assistant", "user"]
		);
		assert.equal(thirdTurns[0]?.content, JSON.stringify(first));
		assert.equal(thirdTurns[2]?.content, JSON.stringify(second));
	});

	void it("does not carry history from one call to the next", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, summary: "x".repeat(30) },
			GOOD_NOTE,
			GOOD_NOTE
		]);
		const provider = providerOver(model);

		await provider.generateJson(NoteSchema, REQUEST);
		await provider.generateJson(NoteSchema, REQUEST);

		assert.equal(model.requests[2]?.turns?.length ?? 0, 0);
		assert.equal(model.requests[2]?.schema, NoteSchema);
	});

	void it("sends the full schema on the first attempt", async () => {
		const model = new ScriptedIaModel([GOOD_NOTE]);

		await providerOver(model).generateJson(NoteSchema, REQUEST);

		assert.equal(model.requests[0]?.schema, NoteSchema);
	});

	void it("asks for the whole top-level field when something inside it fails", async () => {
		const brokenItems = GOOD_ITEMS.map((item, index) =>
			index === 2 ? { ...item, title: "far too long" } : item
		);
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, items: brokenItems },
			{ items: GOOD_ITEMS }
		]);

		const note = await providerOver(model).generateJson(
			NoteSchema,
			REQUEST
		);

		assert.deepEqual(note, GOOD_NOTE);
		assert.deepEqual(model.requestedFields(1), ["items"]);
		assert.match(
			model.correction(1),
			/items\.2\.title has 12 characters and the maximum is 5, so aim for 3\. Rewrite this text: "far too long"/
		);
	});

	void it("quotes a rejected nested text to the model but never in the failures that reach the logs", async () => {
		const brokenReply = {
			items: GOOD_ITEMS.map((item, index) =>
				index === 2 ? { ...item, title: "far too long" } : item
			)
		};
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, ...brokenReply },
			brokenReply,
			brokenReply
		]);

		await assert.rejects(
			providerOver(model).generateJson(NoteSchema, REQUEST),
			error => !JSON.stringify(error).includes("far too long")
		);
		assert.match(model.correction(2), /Rewrite this text: "far too long"/);
	});

	void it("reports every failing field in one correction", async () => {
		const model = new ScriptedIaModel([
			{
				summary: "x".repeat(21),
				items: GOOD_ITEMS,
				fact: "y".repeat(11)
			},
			{ summary: "ok", fact: "ok fact" }
		]);

		await providerOver(model).generateJson(NoteSchema, REQUEST);

		assert.deepEqual(model.requestedFields(1), ["summary", "fact"]);
		assert.match(model.correction(1), /summary has 21 characters/);
		assert.match(model.correction(1), /fact has 11 characters/);
		assert.match(model.correction(1), /rewrite it shorter/);
		assert.match(
			model.correction(1),
			/do not repeat what the other fields/
		);
	});

	void it("measures length like the schema, after trimming", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, summary: `   ${"x".repeat(21)}   ` },
			{ summary: "ok" }
		]);

		await providerOver(model).generateJson(NoteSchema, REQUEST);

		assert.match(model.correction(1), /summary has 21 characters/);
	});

	void it("does not overwrite accepted fields with unrequested ones from the retry", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, summary: "x".repeat(30) },
			{
				summary: "fixed",
				fact: "hijack",
				items: [],
				unknown: true
			}
		]);

		const note = await providerOver(model).generateJson(
			NoteSchema,
			REQUEST
		);

		assert.deepEqual(note, { ...GOOD_NOTE, summary: "fixed" });
		assert.equal(model.requests.length, 2);
	});

	void it("keeps an accepted field even when the retry breaks others it was not asked for", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, summary: "x".repeat(30) },
			{ summary: "fixed", fact: "z".repeat(50) }
		]);

		const note = await providerOver(model).generateJson(
			NoteSchema,
			REQUEST
		);

		assert.equal(note.fact, GOOD_NOTE.fact);
	});

	void it("revalidates the merged result with the full schema, refine included", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, summary: "x".repeat(30) },
			{ summary: "has a fact inside" },
			GOOD_NOTE
		]);

		const note = await providerOver(model).generateJson(
			NoteSchema,
			REQUEST
		);

		assert.deepEqual(note, GOOD_NOTE);
		assert.equal(model.requests.length, 3);
		assert.match(
			model.correction(2),
			/fact must not repeat inside the summary/
		);
		assert.deepEqual(model.requestedFields(2), [
			"summary",
			"items",
			"fact"
		]);
		assert.equal(model.requests[2]?.schema, NoteSchema);
	});

	void it("asks only for the field a refine points at", async () => {
		const PointedSchema = z
			.object({ low: z.number(), high: z.number() })
			.strict()
			.refine(range => range.low < range.high, {
				message: "low must be below high",
				path: ["high"]
			});
		const model = new ScriptedIaModel([{ low: 5, high: 2 }, { high: 9 }]);

		const range = await providerOver(model).generateJson(
			PointedSchema,
			REQUEST
		);

		assert.deepEqual(range, { low: 5, high: 9 });
		assert.deepEqual(model.requestedFields(1), ["high"]);
		assert.match(model.correction(1), /high: low must be below high/);
	});

	void it("fails after three attempts when a field never fits, like before", async () => {
		const tooLong = { ...GOOD_NOTE, summary: "x".repeat(30) };
		const model = new ScriptedIaModel([
			tooLong,
			{ summary: "y".repeat(40) },
			{ summary: "z".repeat(50) }
		]);

		const error = await captureRejection(
			providerOver(model).generateJson(NoteSchema, REQUEST)
		);

		assert.equal(model.requests.length, 3);
		assert.equal(failuresOf(error).length, 3);
		assert.ok(
			failuresOf(error).every(failure =>
				failure.startsWith("output does not match the schema: summary")
			)
		);
	});

	void it("never puts the model text in the failures", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, summary: "private diary entry that is long" }
		]);

		const error = await captureRejection(
			providerOver(model).generateJson(NoteSchema, REQUEST)
		);

		assert.doesNotMatch(failuresOf(error).join("|"), /private diary/);
	});
});

void describe("generateJson unusable replies", () => {
	const unusableReplies: [string, string | object, string][] = [
		[
			"a truncated reply",
			{ text: '{"summary": "cut in the mi', truncated: true },
			"output was truncated"
		],
		["garbage", "totally not json <<<", "output is not valid JSON"],
		["a JSON array", "[1, 2]", "output is not a JSON object"],
		["a bare string", '"hello"', "output is not a JSON object"],
		["null", "null", "output is not a JSON object"]
	];

	for (const [label, reply, reason] of unusableReplies) {
		void it(`keeps ${label} out of the conversation and asks again for everything`, async () => {
			const model = new ScriptedIaModel([reply, GOOD_NOTE]);

			const note = await providerOver(model).generateJson(
				NoteSchema,
				REQUEST
			);

			assert.deepEqual(note, GOOD_NOTE);
			const turns = model.requests[1]?.turns ?? [];
			assert.deepEqual(
				turns.map(turn => turn.role),
				["user"]
			);
			assert.ok(turns.every(turn => !turn.content.includes("cut in")));
			assert.ok(turns[0]?.content.includes(reason));
			assert.match(turns[0]?.content ?? "", /summary, items, fact/);
			assert.equal(model.requests[1]?.schema, NoteSchema);
		});
	}

	void it("keeps the accepted fields when a later reply is unusable", async () => {
		const model = new ScriptedIaModel([
			{ ...GOOD_NOTE, summary: "x".repeat(30) },
			{ text: '{"summary": "tr', truncated: true },
			{ summary: "fixed" }
		]);

		const note = await providerOver(model).generateJson(
			NoteSchema,
			REQUEST
		);

		assert.deepEqual(note, { ...GOOD_NOTE, summary: "fixed" });
		assert.deepEqual(model.requestedFields(2), ["summary"]);
		const lastTurns = model.requests[2]?.turns ?? [];
		assert.deepEqual(
			lastTurns.map(turn => turn.role),
			["assistant", "user", "user"]
		);
		assert.match(lastTurns[2]?.content ?? "", /output was truncated/);
		assert.match(lastTurns[2]?.content ?? "", /only these fields: summary/);
	});

	void it("reports the reason of every unusable attempt", async () => {
		const model = new ScriptedIaModel([
			{ text: "{", truncated: true },
			"nonsense",
			"[]"
		]);

		const error = await captureRejection(
			providerOver(model).generateJson(NoteSchema, REQUEST)
		);

		assert.deepEqual(failuresOf(error), [
			"output was truncated",
			"output is not valid JSON",
			"output is not a JSON object"
		]);
	});

	void it("treats a reply with missing fields as rejected fields, not as unusable", async () => {
		const model = new ScriptedIaModel([
			{ summary: "only this" },
			GOOD_NOTE
		]);

		await providerOver(model).generateJson(NoteSchema, REQUEST);

		assert.deepEqual(model.requestedFields(1), ["items", "fact"]);
	});
});

void describe("generateJson time budget with partial retries", () => {
	void it("stops retrying when the total budget is nearly spent", async () => {
		mock.timers.enable({ apis: ["Date"], now: 0 });
		const wrongReply = { ...GOOD_NOTE, summary: "x".repeat(30) };
		const slowModel = new ScriptedIaModel([wrongReply]);
		const generate = slowModel.generateJson.bind(slowModel);
		slowModel.generateJson = request => {
			mock.timers.tick(22_000);
			return generate(request);
		};

		const error = await captureRejection(
			providerOver(slowModel).generateJson(NoteSchema, {
				...REQUEST,
				timeoutMs: 25_000
			})
		);

		assert.equal(failuresOf(error).length, 2);
		assert.deepEqual(
			slowModel.requests.map(request => request.timeoutMs),
			[25_000, 23_000]
		);
	});
});
