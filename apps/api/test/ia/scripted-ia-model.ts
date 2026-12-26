import {
	type GenerateJsonModelRequest,
	type GenerateTextResult,
	type IaModel
} from "../../src/ia/ia.interface";

export type ScriptedReply = string | object | GenerateTextResult | Error;

function toResult(reply: ScriptedReply): GenerateTextResult {
	if (typeof reply === "string") return { text: reply, truncated: false };
	if ("truncated" in reply && "text" in reply)
		return reply as GenerateTextResult;
	return { text: JSON.stringify(reply), truncated: false };
}

export class ScriptedIaModel implements IaModel {
	readonly isEnabled = true;
	readonly requests: GenerateJsonModelRequest[] = [];

	constructor(private readonly replies: ScriptedReply[]) {}

	generateText(): Promise<GenerateTextResult> {
		return Promise.reject(new Error("generateText is not scripted"));
	}

	generateJson(
		request: GenerateJsonModelRequest
	): Promise<GenerateTextResult> {
		this.requests.push(request);
		const reply =
			this.replies[
				Math.min(this.requests.length, this.replies.length) - 1
			];
		if (reply === undefined)
			return Promise.reject(new Error("ScriptedIaModel needs a reply"));
		if (reply instanceof Error) return Promise.reject(reply);
		return Promise.resolve(toResult(reply));
	}

	requestedFields(call: number): string[] {
		const schema = this.requests[call]?.schema as {
			shape?: Record<string, unknown>;
		};
		return Object.keys(schema.shape ?? {});
	}

	correction(call: number): string {
		return this.requests[call]?.turns?.at(-1)?.content ?? "";
	}
}
