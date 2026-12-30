import { type UiBadgeTone } from "../../../shared/ui";

export interface ImportStatusDisplay {
	label: string;
	icon: string;
	tone: UiBadgeTone;
}

export interface ImportResultDisplay {
	label: string;
	icon: string;
	tone: UiBadgeTone;
	explanation: string;
}
