import { HttpClient } from "@angular/common/http";
import {
	computed,
	DestroyRef,
	inject,
	Injectable,
	signal
} from "@angular/core";
import { Router } from "@angular/router";
import {
	AsyncSubject,
	defer,
	finalize,
	firstValueFrom,
	from,
	map,
	type Observable,
	of,
	tap
} from "rxjs";

import { environment } from "../../../environments/environment";
import { type PremiumFeature, type User } from "../models";
import { buildHttpParams } from "../utils/http-params";
import {
	type AcceptInvitationRequest,
	type AuthResponse,
	type AuthSession,
	type LoginRequest,
	type PendingInvitation,
	type UserResponse
} from "./auth.model";
import { StorageService } from "./storage";
import { ThemeService } from "./theme";
import { type ThemeId } from "./theme.model";

const TOKEN_KEY = "access_token";
const SESSION_ID_KEY = "session_id";
const REFRESH_LOCK_NAME = "completr-refresh";

@Injectable({ providedIn: "root" })
export class AuthService {
	private readonly http = inject(HttpClient);
	private readonly storage = inject(StorageService);
	private readonly router = inject(Router);
	private readonly themeService = inject(ThemeService);

	private readonly _user = signal<User | null>(null);
	private pendingUserLoad: Observable<void> | null = null;
	private userWrites = 0;
	readonly user = this._user.asReadonly();
	private readonly accessToken = signal(this.storage.get(TOKEN_KEY));
	readonly isLoggedIn = computed(
		() => this._user() !== null || this.accessToken() !== null
	);
	readonly isPremium = computed(
		() => this._user()?.premiumAccess?.active ?? false
	);
	private readonly premiumFeatures = computed(
		() => new Set(this._user()?.premiumFeatures ?? [])
	);

	constructor() {
		this.followTokenChangesFromOtherTabs();
	}

	private followTokenChangesFromOtherTabs() {
		if (typeof window === "undefined") return;
		const syncAccessToken = (event: StorageEvent) => {
			if (event.key !== TOKEN_KEY && event.key !== null) return;
			this.accessToken.set(this.storage.get(TOKEN_KEY));
		};
		window.addEventListener("storage", syncAccessToken);
		inject(DestroyRef).onDestroy(() =>
			window.removeEventListener("storage", syncAccessToken)
		);
	}

	hasPremiumFeature(feature: PremiumFeature): boolean {
		return this.isPremium() || this.premiumFeatures().has(feature);
	}

	token(): string | null {
		return this.storage.get(TOKEN_KEY);
	}

	sessionId(): string | null {
		return this.storage.get(SESSION_ID_KEY);
	}

	isAccessTokenExpired(skewSeconds = 30): boolean {
		const token = this.token();
		if (!token) return false;
		const exp = this.decodeExp(token);
		if (exp === null) return false;
		return exp - Date.now() / 1000 <= skewSeconds;
	}

	private decodeExp(token: string): number | null {
		const payload = token.split(".")[1];
		if (!payload) return null;
		try {
			const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
			const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
			const claims = JSON.parse(atob(padded));
			return typeof claims.exp === "number" ? claims.exp : null;
		} catch {
			return null;
		}
	}

	login(credentials: LoginRequest) {
		return this.postAuth("/auth/login", credentials);
	}

	getInvitation(token: string) {
		return this.http
			.get<{
				data: { invitation: PendingInvitation };
			}>(`${environment.apiUrl}/invitations/${token}`)
			.pipe(map(res => res.data.invitation));
	}

	acceptInvitation(data: AcceptInvitationRequest) {
		return this.postAuth("/invitations/accept", data);
	}

	requestPasswordReset(email: string) {
		return this.http.post<void>(
			`${environment.apiUrl}/auth/forgot-password`,
			{ email }
		);
	}

	resetPassword(token: string, password: string) {
		return this.http.post<void>(
			`${environment.apiUrl}/auth/reset-password`,
			{ token, password }
		);
	}

	refresh(): Observable<AuthResponse | null> {
		const staleToken = this.token();
		const locks =
			typeof navigator === "undefined" ? undefined : navigator.locks;
		if (!locks) return this.postAuth("/auth/refresh", {});
		return from(
			locks.request(REFRESH_LOCK_NAME, () => {
				const current = this.token();
				if (staleToken && current && current !== staleToken)
					return Promise.resolve(null);
				return firstValueFrom(this.postAuth("/auth/refresh", {}));
			})
		);
	}

	private postAuth(path: string, body: unknown): Observable<AuthResponse> {
		return this.http
			.post<AuthResponse>(`${environment.apiUrl}${path}`, body, {
				withCredentials: true
			})
			.pipe(tap(res => this.saveTokens(res)));
	}

	loadUser() {
		return defer(() => {
			const settled = new AsyncSubject<void>();
			const pendingLoad = settled.asObservable();
			const writesAtStart = this.userWrites;
			this.pendingUserLoad = pendingLoad;
			return this.http
				.get<UserResponse>(`${environment.apiUrl}/users/me`)
				.pipe(
					tap(res => {
						if (writesAtStart === this.userWrites)
							this._user.set(res.data.user);
						if (res.data.user.theme) {
							this.themeService.setLocal(
								res.data.user.theme as ThemeId
							);
						}
					}),
					finalize(() => {
						if (this.pendingUserLoad === pendingLoad)
							this.pendingUserLoad = null;
						settled.next();
						settled.complete();
					})
				);
		});
	}

	userSettled(): Observable<void> {
		return defer(() =>
			this._user() === null && this.pendingUserLoad
				? this.pendingUserLoad
				: of(undefined)
		);
	}

	setLargePagesEnabled(largePagesEnabled: boolean) {
		return this.savePreference({ largePagesEnabled });
	}

	setCompilationPromptsEnabled(compilationPromptsEnabled: boolean) {
		return this.savePreference({ compilationPromptsEnabled });
	}

	private savePreference(
		preference: Pick<
			User,
			"largePagesEnabled" | "compilationPromptsEnabled"
		>
	) {
		return this.http
			.patch<UserResponse>(`${environment.apiUrl}/users/me`, preference)
			.pipe(
				tap(res => {
					this.userWrites++;
					this._user.set(res.data.user);
				})
			);
	}

	logout() {
		this.http
			.post(
				`${environment.apiUrl}/auth/logout`,
				{},
				{ withCredentials: true }
			)
			.subscribe();
		this.clearSession();
	}

	clearSession() {
		this.storage.remove(TOKEN_KEY);
		this.storage.remove(SESSION_ID_KEY);
		this.accessToken.set(null);
		this._user.set(null);
		this.router.navigate(["/login"]);
	}

	getSessions(params?: { limit?: number; offset?: number }) {
		const query = buildHttpParams(params);
		return this.http
			.get<{
				data: { sessions: AuthSession[]; total: number };
			}>(`${environment.apiUrl}/auth/sessions`, { params: query })
			.pipe(map(res => res.data));
	}

	changePassword(currentPassword: string, password: string) {
		return this.http.patch(`${environment.apiUrl}/auth/password`, {
			currentPassword,
			password
		});
	}

	revokeSession(sessionId: string) {
		return this.http.delete(
			`${environment.apiUrl}/auth/sessions/${sessionId}`,
			{ responseType: "text" }
		);
	}

	revokeOtherSessions(currentSessionId: string) {
		return this.http
			.delete<{
				data: { revoked: number };
			}>(`${environment.apiUrl}/auth/sessions/others/${currentSessionId}`)
			.pipe(map(res => res.data.revoked));
	}

	private saveTokens(res: AuthResponse) {
		this.storage.set(TOKEN_KEY, res.data.access_token);
		this.storage.set(SESSION_ID_KEY, res.data.session_id);
		this.accessToken.set(res.data.access_token);
	}
}
