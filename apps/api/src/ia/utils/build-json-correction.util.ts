export function buildFieldsCorrection(
	problems: string[],
	fields: string[]
): string {
	return [
		"Your previous reply was rejected:",
		...problems.map(problem => `- ${problem}`),
		`Reply with a JSON object that contains only these fields: ${fields.join(", ")}. Do not repeat the fields that were already accepted. When a text was too long, rewrite it shorter instead of cutting it, and do not repeat what the other fields already say.`
	].join("\n");
}

export function buildWholeCorrection(problems: string[]): string {
	return [
		"Your previous reply was rejected:",
		...problems.map(problem => `- ${problem}`),
		"Reply again with the complete JSON. When a text was too long, rewrite it shorter instead of cutting it."
	].join("\n");
}

export function buildUnusableReplyCorrection(
	reason: string,
	fields: string[] | null
): string {
	const request = fields
		? `Reply with a JSON object that contains only these fields: ${fields.join(", ")}.`
		: "Reply again with the complete JSON.";
	return `Your previous reply was rejected because ${reason}. ${request}`;
}
