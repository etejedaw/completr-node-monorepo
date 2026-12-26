import { type CanActivateFn } from "@angular/router";
import { map } from "rxjs";

import { redirectToHome } from "./home-redirect";

export const guestGuard: CanActivateFn = () =>
	redirectToHome("/backlog").pipe(map(home => home ?? true));
