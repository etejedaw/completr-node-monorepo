import { type SettingsSection } from "./settings-sections.model";

export const SETTINGS_SECTIONS: SettingsSection[] = [
	{
		path: "profile",
		label: "Profile",
		icon: "person",
		description: "Name, bio and avatar"
	},
	{
		path: "privacy",
		label: "Privacy",
		icon: "lock",
		description: "Who sees each section"
	},
	{
		path: "appearance",
		label: "Appearance",
		icon: "palette",
		description: "Theme and suggestions"
	},
	{
		path: "security",
		label: "Security",
		icon: "shield",
		description: "Password and sessions"
	},
	{
		path: "import",
		label: "Import library",
		icon: "upload_file",
		description: "Bring your Steam games"
	},
	{
		path: "data",
		label: "Your data",
		icon: "folder_shared",
		description: "Download or delete your data"
	}
];
