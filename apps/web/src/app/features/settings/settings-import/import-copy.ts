import { type LibraryImportType } from "../../../core/models";
import { type UiSegmentedOption } from "../../../shared/ui";
import { type ImportCopy } from "./import-copy.model";

export const IMPORT_COPY: Record<LibraryImportType, ImportCopy> = {
	library: {
		label: "Library",
		icon: "shelves",
		destination: "My Shelf",
		uploadHeading: "Import your Steam library",
		uploadDescription:
			"Add the games you own on Steam to My Shelf from a file. It doesn't create runs in My Games.",
		exportUrl: "https://www.lorenzostanco.com/lab/steam/",
		exportStep:
			"Load your library with your Steam profile. Its game details must be public on Steam.",
		fileLabel: "Steam library CSV",
		submitLabel: "Import library",
		runningHeading: "Importing your library",
		readyHeading: "Your library import is ready",
		stoppedHeading: "Your library import stopped early",
		keptOnUndo:
			"the ones you've edited since, the games you already had on My Shelf and all your runs in My Games.",
		undoneOutcome:
			"The games it added are no longer on My Shelf, except the ones you had edited."
	},
	wishlist: {
		label: "Wishlist",
		icon: "redeem",
		destination: "Want to Get",
		uploadHeading: "Import your Steam wishlist",
		uploadDescription:
			"Add the games on your Steam wishlist to Want to Get from a file. They go after the ones you already have there.",
		exportUrl: "https://www.lorenzostanco.com/lab/steam/wishlist/",
		exportStep:
			"Load your wishlist with your Steam profile. It must be public on Steam.",
		fileLabel: "Steam wishlist CSV",
		submitLabel: "Import wishlist",
		runningHeading: "Importing your wishlist",
		readyHeading: "Your wishlist import is ready",
		stoppedHeading: "Your wishlist import stopped early",
		keptOnUndo: "the games you added to Want to Get yourself.",
		undoneOutcome: "The games it added are no longer on Want to Get."
	}
};

export const IMPORT_TYPE_OPTIONS: readonly UiSegmentedOption<LibraryImportType>[] =
	(["library", "wishlist"] as const).map(type => ({
		value: type,
		label: IMPORT_COPY[type].label,
		icon: IMPORT_COPY[type].icon
	}));
