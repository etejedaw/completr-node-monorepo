import z from "zod";

import { type SchemaShape } from "../ia.types";

export function readObjectShape(
	schema: z.ZodType
): SchemaShape | null {
	return schema instanceof z.ZodObject
		? (schema.shape as SchemaShape)
		: null;
}

export function buildFieldsSchema(
	shape: SchemaShape,
	fields: string[]
): z.ZodType {
	return z.object(
		Object.fromEntries(fields.map(field => [field, shape[field]]))
	);
}
