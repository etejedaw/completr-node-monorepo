import { type BacklogStatus } from "../../../core/models";

export interface CoopRunOptions {
	entryId: () => string | undefined;
	onSynced: (syncedStatus: BacklogStatus | null) => void;
}
