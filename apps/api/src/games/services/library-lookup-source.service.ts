import { ServiceError } from "../../common/errors/service-error";
import { PinoLogger } from "../../common/logger/pino.logger";
import {
	EXTERNAL_DATA_THROTTLE_SUFFIXES,
	IGDB_AUTH_ERROR,
	LIBRARY_SOURCE_MAX_CONSECUTIVE_FAILURES
} from "../games.constants";
import { type OnlineSearchSource } from "../games.types";

const logger = new PinoLogger("LibraryLookup");

export class LibraryLookupSource {
	private consecutiveFailures = 0;
	private paused = false;

	constructor(private readonly source: OnlineSearchSource) {}

	get isPaused() {
		return this.paused;
	}

	async ask<T>(request: () => Promise<T>): Promise<T | null> {
		if (this.paused) return null;
		try {
			const answer = await request();
			this.consecutiveFailures = 0;
			return answer;
		} catch (error) {
			this.recordFailure(error);
			return null;
		}
	}

	private recordFailure(error: unknown) {
		this.consecutiveFailures++;
		this.paused =
			stopsAnsweringUntilLater(error) ||
			this.consecutiveFailures >= LIBRARY_SOURCE_MAX_CONSECUTIVE_FAILURES;
		logger.warn(`${this.source}Lookup`, "request failed", {
			error,
			paused: this.paused
		});
	}
}

function stopsAnsweringUntilLater(error: unknown) {
	if (!(error instanceof ServiceError)) return false;
	return (
		error.code === IGDB_AUTH_ERROR ||
		EXTERNAL_DATA_THROTTLE_SUFFIXES.some(suffix =>
			error.code.endsWith(suffix)
		)
	);
}
