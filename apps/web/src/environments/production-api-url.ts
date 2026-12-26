const DEFAULT_API_URL = "https://api.completr.app";
const ETEJEDA_API_URL = "https://completr-backend.app.etejeda.dev";

export function productionApiUrl(hostname: string): string {
	return hostname.endsWith(".etejeda.dev")
		? ETEJEDA_API_URL
		: DEFAULT_API_URL;
}
