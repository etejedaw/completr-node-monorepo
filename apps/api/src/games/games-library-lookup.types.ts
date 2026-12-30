export type LibraryGameMatch =
	| { status: "found"; gameId: string; created: boolean }
	| { status: "ambiguous"; candidateIds: string[] }
	| { status: "possible_compilation" }
	| { status: "not_found" }
	| { status: "unavailable" };
