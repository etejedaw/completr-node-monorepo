import { inject, Injectable, signal } from "@angular/core";
import { type Observable, tap } from "rxjs";

import { type LibraryImport } from "../models";
import { AuthService } from "./auth";
import { StorageService } from "./storage";

const STORAGE_KEY_PREFIX = "completr.import-notice.";

@Injectable({ providedIn: "root" })
export class LibraryImportsNoticeService {
	private readonly auth = inject(AuthService);
	private readonly storage = inject(StorageService);
	private readonly changes = signal(0);

	rememberWhenQueued(
		request: Observable<LibraryImport>
	): Observable<LibraryImport> {
		const key = this.storageKey();
		return request.pipe(
			tap(({ id }) => {
				if (!key) return;
				this.storage.set(key, id);
				this.markChanged();
			})
		);
	}

	isPending(importId: string): boolean {
		this.changes();
		const key = this.storageKey();
		return key !== null && this.storage.get(key) === importId;
	}

	forget(importId: string) {
		const key = this.storageKey();
		if (!key || this.storage.get(key) !== importId) return;
		this.storage.remove(key);
		this.markChanged();
	}

	private storageKey(): string | null {
		const userId = this.auth.user()?.id;
		return userId ? `${STORAGE_KEY_PREFIX}${userId}` : null;
	}

	private markChanged() {
		this.changes.update(count => count + 1);
	}
}
