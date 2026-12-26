import z from "zod";

import { REWIND_INSIGHT_KINDS } from "../../rewind/rewind.constants";
import { type RewindAiRecap } from "../../rewind/rewind.interface";

export const REWIND_AI_RECAP_INSIGHT_COUNT = 3;

export const REWIND_AI_RECAP_SUMMARY_PARAGRAPHS = 2;

const LAST_RESORT_LENGTH_PERCENT = 115;

const SUMMARY_PARAGRAPH_SEPARATOR = /\n\s*\n/;

export const REWIND_AI_RECAP_LIMITS = {
	headline: { schema: 100, prompt: 80 },
	summary: { schema: 820, prompt: 580 },
	summaryParagraph: { schema: 400, prompt: 280 },
	insightTitle: { schema: 50, prompt: 40 },
	insightBody: { schema: 300, prompt: 200 },
	funFact: { schema: 200, prompt: 160 },
	nextYearChallenge: { schema: 180, prompt: 140 }
} as const;

type RecapTextName = keyof typeof REWIND_AI_RECAP_LIMITS;

function promptedMaxLength(text: RecapTextName): number {
	return REWIND_AI_RECAP_LIMITS[text].schema;
}

function lastResortMaxLength(text: RecapTextName): number {
	return Math.floor(
		(REWIND_AI_RECAP_LIMITS[text].schema * LAST_RESORT_LENGTH_PERCENT) / 100
	);
}

function summaryParagraphs(summary: string): string[] {
	return summary
		.split(SUMMARY_PARAGRAPH_SEPARATOR)
		.map(paragraph => paragraph.trim())
		.filter(Boolean);
}

function describeSummaryOverflows(
	summary: string,
	maxLength: number
): string[] {
	const paragraphs = summaryParagraphs(summary);
	const overflowingParagraphs = paragraphs.flatMap((paragraph, index) =>
		paragraph.length > maxLength
			? [
					`summary paragraph ${index + 1} has ${paragraph.length} characters and the maximum is ${maxLength}, so aim for ${REWIND_AI_RECAP_LIMITS.summaryParagraph.prompt}`
				]
			: []
	);
	return paragraphs.length > REWIND_AI_RECAP_SUMMARY_PARAGRAPHS
		? [
				`summary has ${paragraphs.length} paragraphs and the maximum is ${REWIND_AI_RECAP_SUMMARY_PARAGRAPHS}`,
				...overflowingParagraphs
			]
		: overflowingParagraphs;
}

function hasDistinctKinds(insights: { kind: string }[]): boolean {
	return (
		new Set(insights.map(insight => insight.kind)).size === insights.length
	);
}

function buildRecapSchema(
	maxLengthOf: (text: RecapTextName) => number
): z.ZodType<RewindAiRecap> {
	const recapText = (text: RecapTextName) =>
		z.string().trim().min(1).max(maxLengthOf(text));
	const paragraphMaxLength = maxLengthOf("summaryParagraph");

	const insightSchema = z
		.object({
			kind: z.enum(REWIND_INSIGHT_KINDS),
			title: recapText("insightTitle"),
			body: recapText("insightBody")
		})
		.strict();

	return z
		.object({
			headline: recapText("headline"),
			summary: recapText("summary").refine(
				summary =>
					describeSummaryOverflows(summary, paragraphMaxLength)
						.length === 0,
				{
					error: issue =>
						describeSummaryOverflows(
							String(issue.input),
							paragraphMaxLength
						).join("; ")
				}
			),
			insights: z
				.array(insightSchema)
				.length(REWIND_AI_RECAP_INSIGHT_COUNT)
				.refine(hasDistinctKinds, {
					message: "insight kinds must not repeat"
				}),
			funFact: recapText("funFact"),
			nextYearChallenge: recapText("nextYearChallenge")
		})
		.strict();
}

export const RewindAiRecapSchema = buildRecapSchema(promptedMaxLength);

export const RewindAiRecapLastResortSchema =
	buildRecapSchema(lastResortMaxLength);
