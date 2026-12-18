import { type JsonObjectReading } from "../ia.types";
import { parseJsonOutput } from "./parse-json-output.util";

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readJsonObject(text: string): JsonObjectReading {
	let parsed: unknown;
	try {
		parsed = parseJsonOutput(text);
	} catch {
		return { ok: false, reason: "output is not valid JSON" };
	}
	if (!isPlainObject(parsed))
		return { ok: false, reason: "output is not a JSON object" };
	return { ok: true, value: parsed };
}
