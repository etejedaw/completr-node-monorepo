import { type z } from "zod";

import { apiKeysConfig } from "../common/config/api-keys.config";
import { PinoLogger } from "../common/logger/pino.logger";
import { DeepseekModel } from "./deepseek/deepseek.provider";
import * as iaServiceError from "./errors/ia.service-error";
import {
	type GenerateJsonRequest,
	type GenerateTextRequest,
	type GenerateTextResult,
	type IaModel
} from "./ia.interface";
import { type JsonOutcome } from "./ia.types";
import { JsonRetrySession } from "./json-retry.session";

const logger = new PinoLogger("IaProvider");

const MAX_TEMPERATURE = 2;
const JSON_ATTEMPTS = 3;
const JSON_TOTAL_BUDGET_MS = 45_000;
const MIN_RETRY_BUDGET_MS = 5_000;
const SCHEMA_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

export class IaProvider {
	constructor(private readonly model: IaModel) {}

	get isConfigured(): boolean {
		return this.model.isEnabled;
	}

	async generateText(
		request: GenerateTextRequest
	): Promise<GenerateTextResult> {
		const invalidReason = this.findInvalidReason(request);
		if (invalidReason)
			throw iaServiceError.invalidInputError(invalidReason);

		return await this.model.generateText({
			...request,
			instructions: request.instructions.trim(),
			content: request.content.trim()
		});
	}

	async generateJson<T>(
		schema: z.ZodType<T>,
		request: GenerateJsonRequest,
		lastResortSchema?: z.ZodType<T>
	): Promise<T> {
		const invalidReason =
			this.findInvalidReason(request) ??
			this.findInvalidSchemaNameReason(request.schemaName);
		if (invalidReason)
			throw iaServiceError.invalidInputError(invalidReason);

		const schemaName = request.schemaName.trim();
		const modelRequest = {
			...request,
			instructions: request.instructions.trim(),
			content: request.content.trim(),
			schemaName
		};

		const session = new JsonRetrySession(schema, lastResortSchema);
		const deadline = Date.now() + JSON_TOTAL_BUDGET_MS;
		for (let attempt = 1; attempt <= JSON_ATTEMPTS; attempt++) {
			const remainingMs = deadline - Date.now();
			if (attempt > 1 && remainingMs < MIN_RETRY_BUDGET_MS) break;
			try {
				const result = await this.model.generateJson({
					...modelRequest,
					...session.nextRequest,
					timeoutMs: Math.min(
						modelRequest.timeoutMs ?? remainingMs,
						remainingMs
					)
				});
				const outcome = session.receive(result);
				if (outcome.ok) return outcome.data;
			} catch (error) {
				const settled = this.settleSession(session, schemaName);
				if (settled.ok) return settled.data;
				throw error;
			}
		}
		const settled = this.settleSession(session, schemaName);
		if (settled.ok) return settled.data;
		throw iaServiceError.invalidOutputError({
			schemaName,
			failures: session.failures
		});
	}

	private settleSession<T>(
		session: JsonRetrySession<T>,
		schemaName: string
	): JsonOutcome<T> {
		const lastResort = session.settle();
		if (lastResort.ok)
			logger.warn(
				"generateJson",
				"accepted with the last resort schema",
				{ schemaName, exceeded: lastResort.exceeded }
			);
		return lastResort;
	}

	private findInvalidSchemaNameReason(schemaName: string): string | null {
		const trimmed = schemaName.trim();
		if (!trimmed) return "schemaName is blank";
		if (!SCHEMA_NAME_PATTERN.test(trimmed))
			return "schemaName must be 1-64 letters, digits, underscores or hyphens";
		return null;
	}

	private findInvalidReason(request: GenerateTextRequest): string | null {
		if (!request.instructions.trim()) return "instructions are blank";
		if (!request.content.trim()) return "content is blank";
		if (!this.isOptionalPositiveInteger(request.maxTokens))
			return "maxTokens must be a positive integer";
		if (!this.isOptionalPositiveInteger(request.timeoutMs))
			return "timeoutMs must be a positive integer";
		if (!this.isValidTemperature(request.temperature))
			return `temperature must be between 0 and ${MAX_TEMPERATURE}`;
		return null;
	}

	private isOptionalPositiveInteger(value: number | undefined): boolean {
		if (value === undefined) return true;
		return Number.isInteger(value) && value > 0;
	}

	private isValidTemperature(value: number | undefined): boolean {
		if (value === undefined) return true;
		return Number.isFinite(value) && value >= 0 && value <= MAX_TEMPERATURE;
	}
}

export const iaProvider = new IaProvider(
	DeepseekModel.create(apiKeysConfig.DEEPSEEK_API_KEY)
);
