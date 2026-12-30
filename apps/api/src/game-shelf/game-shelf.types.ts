export type ShelfCopyOutcome =
	| { status: "added"; entryId: string }
	| { status: "already_owned" }
	| { status: "limit_reached" };
