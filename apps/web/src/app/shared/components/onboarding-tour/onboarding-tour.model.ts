export interface SectionItem {
	route: string;
	icon: string;
	name: string;
	hint: string;
	colorClass: string;
}

export interface Step {
	icon: string;
	heading: string;
	tagline: string;
	items: SectionItem[];
}
