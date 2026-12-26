import {
	ChangeDetectionStrategy,
	Component,
	inject,
	signal
} from "@angular/core";
import { form, FormField, required } from "@angular/forms/signals";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";

import { AuthService } from "../../../core/services/auth";
import { homeRouteFor } from "../../../core/utils/home-route";
import { BETA_SIGNUP_URL } from "../../../shared/constants/beta-signup";
import {
	UiAlert,
	UiButton,
	UiFieldLabel,
	UiIconButton,
	UiInput
} from "../../../shared/ui";
import { AuthPage } from "../auth-page/auth-page";

@Component({
	selector: "app-login",
	imports: [
		UiFieldLabel,
		FormField,
		UiAlert,
		UiButton,
		UiIconButton,
		UiInput,
		RouterLink,
		AuthPage
	],
	templateUrl: "./login.html",
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class Login {
	private readonly auth = inject(AuthService);
	private readonly router = inject(Router);
	private readonly route = inject(ActivatedRoute);

	protected readonly betaSignupUrl = BETA_SIGNUP_URL;
	protected readonly isLoading = signal(false);
	protected readonly error = signal("");
	protected readonly showPassword = signal(false);

	protected toggleShowPassword() {
		this.showPassword.update(v => !v);
	}

	protected readonly model = signal({ email: "", password: "" });

	protected readonly form = form(this.model, path => {
		required(path.email);
		required(path.password);
	});

	protected onSubmit(event: Event) {
		event.preventDefault();
		if (this.isLoading() || this.form().invalid()) return;

		this.isLoading.set(true);
		this.error.set("");

		const { email, password } = this.form().value();
		this.auth.login({ email, password }).subscribe({
			next: () => {
				const enterApp = () =>
					this.router.navigateByUrl(this.resolveReturnUrl());
				this.auth.loadUser().subscribe({
					next: enterApp,
					error: enterApp
				});
			},
			error: err => {
				this.isLoading.set(false);
				this.error.set(this.messageFor(err));
			}
		});
	}

	private resolveReturnUrl(): string {
		const raw = this.route.snapshot.queryParamMap.get("returnUrl");
		if (raw && raw.startsWith("/") && !raw.startsWith("//")) {
			return raw;
		}
		return homeRouteFor(this.auth.user()?.role, "/backlog");
	}

	private messageFor(err: { status?: number }): string {
		if (err.status === 401) return "Invalid email or password.";
		if (err.status === 422) return "Enter your email and password.";
		if (err.status === 429) return "";
		return "Login failed. Please try again.";
	}
}
