import { productionApiUrl } from "./production-api-url";

export const environment = {
	production: true,
	apiUrl: productionApiUrl(window.location.hostname),
	landingUrl: "https://www.completr.app"
};
