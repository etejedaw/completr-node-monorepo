import { DOCUMENT } from "@angular/common";
import { inject } from "@angular/core";
import { type CanActivateFn } from "@angular/router";
import { map } from "rxjs";

import { BETA_SIGNUP_URL } from "../../shared/constants/beta-signup";
import { redirectToHome } from "./home-redirect";

export const betaSignupRedirectGuard: CanActivateFn = () => {
	const document = inject(DOCUMENT);
	return redirectToHome("/backlog").pipe(
		map(home => {
			if (home) return home;
			document.defaultView?.location.assign(BETA_SIGNUP_URL);
			return false;
		})
	);
};
