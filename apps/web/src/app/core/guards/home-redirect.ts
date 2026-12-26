import { inject } from "@angular/core";
import { Router, type UrlTree } from "@angular/router";
import { catchError, map, type Observable, of } from "rxjs";

import { AuthService } from "../services/auth";
import { homeRouteFor } from "../utils/home-route";

export function redirectToHome(
	memberHome?: string
): Observable<UrlTree | null> {
	const auth = inject(AuthService);
	const router = inject(Router);
	const homeWhileSignedIn = () =>
		auth.token()
			? router.parseUrl(homeRouteFor(auth.user()?.role, memberHome))
			: null;

	if (auth.user() || !auth.token()) return of(homeWhileSignedIn());

	return auth.loadUser().pipe(
		map(homeWhileSignedIn),
		catchError(() => of(homeWhileSignedIn()))
	);
}
