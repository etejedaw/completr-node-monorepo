import { type Signal } from "@angular/core";

export type CoopPartnersStatus = "loading" | "ready" | "error";

export interface CoopPartnersConfig {
	panelOpen: Signal<boolean>;
	selected: Signal<readonly string[]>;
}
