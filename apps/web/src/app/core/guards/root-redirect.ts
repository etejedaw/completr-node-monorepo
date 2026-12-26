import { inject } from "@angular/core";
import { type RedirectFunction, Router } from "@angular/router";
import { map } from "rxjs";

import { redirectToHome } from "./home-redirect";

export const rootRedirect: RedirectFunction = () => {
	const router = inject(Router);
	return redirectToHome().pipe(
		map(home => home ?? router.parseUrl("/login"))
	);
};
