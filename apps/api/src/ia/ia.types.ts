import { type z } from "zod";

export type JsonOutcome<T> = { ok: true; data: T } | { ok: false };

export type LastResortOutcome<T> =
	{ ok: true; data: T; exceeded: string[] } | { ok: false };

export type SchemaShape = Record<string, z.ZodType>;

export type JsonObjectReading =
	| { ok: true; value: Record<string, unknown> }
	| { ok: false; reason: string };
