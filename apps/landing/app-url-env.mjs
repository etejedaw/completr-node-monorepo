import { envField } from "astro/config";

const PRODUCTION_APP_URL = "https://web.completr.app";
const DEVELOPMENT_APP_URL = "http://localhost:4200";

export function appUrlEnv() {
	return {
		name: "app-url-env",
		hooks: {
			"astro:config:setup": ({ command, updateConfig }) => {
				updateConfig({
					env: {
						schema: {
							PUBLIC_APP_URL: envField.string({
								context: "client",
								access: "public",
								url: true,
								default:
									command === "dev"
										? DEVELOPMENT_APP_URL
										: PRODUCTION_APP_URL
							})
						}
					}
				});
			}
		}
	};
}
