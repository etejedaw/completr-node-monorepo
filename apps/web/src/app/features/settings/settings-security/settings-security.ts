import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	type OnInit,
	signal
} from "@angular/core";
import {
	form,
	FormField,
	maxLength,
	required,
	validate
} from "@angular/forms/signals";

import { AuthService } from "../../../core/services/auth";
import { type AuthSession } from "../../../core/services/auth.model";
import { ToastService } from "../../../core/services/toast";
import {
	failedPasswordRules,
	PASSWORD_MAX_LENGTH
} from "../../../core/utils/password-policy";
import { problemType } from "../../../core/utils/problem-details";
import { PasswordRules } from "../../../shared/components/password-rules/password-rules";
import { SESSIONS_PAGE_SIZE } from "../../../shared/constants/page-sizes";
import {
	UiBadge,
	UiButton,
	UiDialog,
	UiFieldError,
	UiIconButton,
	UiInput,
	UiPagination,
	UiSkeleton
} from "../../../shared/ui";
import { SettingsPanel } from "../components/settings-panel";
import { SettingsRow } from "../components/settings-row";
import { currentSessionFirst, describeDevice, timeAgo } from "./session-device";

const CURRENT_PASSWORD_MAX_LENGTH = 128;
const INVALID_CURRENT_PASSWORD = "AUTH_INVALID_CURRENT_PASSWORD";
const EMPTY_PASSWORDS = {
	currentPassword: "",
	newPassword: "",
	confirmPassword: ""
};

@Component({
	selector: "app-settings-security",
	imports: [
		FormField,
		PasswordRules,
		SettingsPanel,
		SettingsRow,
		UiBadge,
		UiButton,
		UiDialog,
		UiIconButton,
		UiInput,
		UiPagination,
		UiSkeleton,
		UiFieldError
	],
	templateUrl: "./settings-security.html",
	host: { class: "contents" },
	changeDetection: ChangeDetectionStrategy.OnPush
})
export class SettingsSecurity implements OnInit {
	private readonly authService = inject(AuthService);
	private readonly toast = inject(ToastService);

	protected readonly describeDevice = describeDevice;
	protected readonly timeAgo = timeAgo;

	protected readonly passwords = signal(EMPTY_PASSWORDS);
	private readonly rejectedCurrentPassword = signal<string | null>(null);
	protected readonly passwordForm = form(this.passwords, path => {
		required(path.currentPassword, {
			message: "Enter your current password."
		});
		maxLength(path.currentPassword, CURRENT_PASSWORD_MAX_LENGTH);
		validate(path.currentPassword, ({ value }) =>
			value() === this.rejectedCurrentPassword()
				? {
						kind: "currentPasswordRejected",
						message: "That's not your current password."
					}
				: null
		);
		maxLength(path.newPassword, PASSWORD_MAX_LENGTH);
		maxLength(path.confirmPassword, PASSWORD_MAX_LENGTH);
		validate(path.newPassword, ({ value }) =>
			failedPasswordRules(value()).length > 0
				? {
						kind: "passwordPolicy",
						message: "Meet every requirement below."
					}
				: null
		);
		validate(path.confirmPassword, ({ value, valueOf }) =>
			value() !== valueOf(path.newPassword)
				? {
						kind: "passwordMismatch",
						message: "Both passwords must match."
					}
				: null
		);
	});
	protected readonly showPasswords = signal(false);
	protected readonly changingPassword = signal(false);

	protected readonly currentSessionId = signal(this.authService.sessionId());
	private readonly sessionsPage = signal<AuthSession[]>([]);
	protected readonly sessions = computed(() =>
		currentSessionFirst(this.sessionsPage(), this.currentSessionId())
	);
	protected readonly total = signal(0);
	protected readonly offset = signal(0);
	protected readonly limit = SESSIONS_PAGE_SIZE;
	protected readonly sessionsLoading = signal(true);
	protected readonly revokingSessionId = signal<string | null>(null);
	protected readonly confirmingSignOutOthers = signal(false);
	protected readonly signingOutOthers = signal(false);
	protected readonly otherSessionsCount = computed(() =>
		Math.max(this.total() - 1, 0)
	);
	protected readonly signOutOthersHeading = computed(() => {
		const count = this.otherSessionsCount();
		return `Sign out ${count} other ${count === 1 ? "device" : "devices"}?`;
	});

	ngOnInit() {
		this.loadSessions();
	}

	protected changePassword() {
		if (this.changingPassword()) return;
		if (this.passwordForm().invalid()) {
			this.passwordForm().markAsTouched();
			return;
		}
		this.changingPassword.set(true);
		const { currentPassword, newPassword } = this.passwords();
		this.authService
			.changePassword(currentPassword, newPassword)
			.subscribe({
				next: () => {
					this.changingPassword.set(false);
					this.rejectedCurrentPassword.set(null);
					this.passwords.set(EMPTY_PASSWORDS);
					this.passwordForm().reset();
					this.showPasswords.set(false);
					this.toast.success(
						"Password updated. Your other devices were signed out."
					);
					this.offset.set(0);
					this.loadSessions();
				},
				error: (error: unknown) => {
					this.changingPassword.set(false);
					if (problemType(error) === INVALID_CURRENT_PASSWORD) {
						this.rejectedCurrentPassword.set(currentPassword);
						this.passwordForm.currentPassword().markAsTouched();
						return;
					}
					this.toast.warning("Could not update your password.");
				}
			});
	}

	protected goToSessionsPage(offset: number) {
		this.offset.set(offset);
		this.loadSessions();
	}

	protected revokeSession(session: AuthSession) {
		if (this.revokingSessionId()) return;
		this.revokingSessionId.set(session.id);
		this.authService.revokeSession(session.id).subscribe({
			next: () => {
				this.revokingSessionId.set(null);
				this.toast.success(
					`Signed out ${describeDevice(session.deviceInfo).name}.`
				);
				this.loadSessions();
			},
			error: () => {
				this.revokingSessionId.set(null);
				this.toast.warning("Could not sign out that device.");
			}
		});
	}

	protected cancelSignOutOthers() {
		if (this.signingOutOthers()) return;
		this.confirmingSignOutOthers.set(false);
	}

	protected signOutOtherSessions() {
		if (this.signingOutOthers()) return;
		const current = this.currentSessionId();
		if (!current) {
			this.toast.warning("Sign in again to manage your devices.");
			return;
		}
		this.signingOutOthers.set(true);
		this.authService.revokeOtherSessions(current).subscribe({
			next: count => {
				this.signingOutOthers.set(false);
				this.confirmingSignOutOthers.set(false);
				this.toast.success(
					count === 0
						? "No other devices were signed in."
						: `Signed out ${count} other device${count === 1 ? "" : "s"}.`
				);
				this.offset.set(0);
				this.loadSessions();
			},
			error: () => {
				this.signingOutOthers.set(false);
				this.toast.warning("Could not sign out your other devices.");
			}
		});
	}

	private loadSessions() {
		this.sessionsLoading.set(true);
		this.authService
			.getSessions({ limit: this.limit, offset: this.offset() })
			.subscribe({
				next: data => {
					this.sessionsPage.set(data.sessions);
					this.total.set(data.total);
					this.sessionsLoading.set(false);
				},
				error: () => this.sessionsLoading.set(false)
			});
	}
}
