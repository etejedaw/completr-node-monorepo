import { type UiActionMenuLink } from "../action-menu/ui-action-menu.model";

export interface UiPickerAvatar {
	src: string | null;
	name: string;
}

export interface UiPickerOption {
	value: string;
	label: string;
	shortLabel?: string;
	icon?: string;
	iconClass?: string;
	iconColor?: string | null;
	avatar?: UiPickerAvatar;
	count?: number | null;
	hint?: string;
	locked?: boolean;
	link?: string;
	fragment?: string;
}

export interface UiPickerAction {
	id: string;
	label: string;
	icon: string;
	link?: UiActionMenuLink;
}

export type UiPickerTriggerSize = "sm" | "md";

export type UiMultiPickerVariant = "field" | "compact";
