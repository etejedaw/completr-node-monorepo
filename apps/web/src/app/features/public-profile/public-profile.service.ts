import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { map } from "rxjs";

import { environment } from "../../../environments/environment";
import { type TagGamesQuery } from "../../core/services/mood-tags.model";
import { buildHttpParams } from "../../core/utils/http-params";
import {
	type PublicFavoriteTagsResponse,
	type PublicProfile,
	type PublicTagGamesResponse
} from "./public-profile.model";

@Injectable({ providedIn: "root" })
export class PublicProfileService {
	private readonly http = inject(HttpClient);

	getProfile(username: string) {
		return this.http
			.get<{
				data: PublicProfile;
			}>(`${environment.apiUrl}/users/${username}`)
			.pipe(map(res => res.data));
	}

	getFavoriteTags(username: string) {
		return this.http
			.get<PublicFavoriteTagsResponse>(
				`${environment.apiUrl}/users/${encodeURIComponent(username)}/tags`
			)
			.pipe(map(res => res.data.tags));
	}

	getTagGames(
		username: string,
		code: string,
		{ limit, offset }: TagGamesQuery
	) {
		return this.http
			.get<PublicTagGamesResponse>(
				`${environment.apiUrl}/users/${encodeURIComponent(username)}/tags/${encodeURIComponent(code)}/games`,
				{ params: buildHttpParams({ limit, offset }) }
			)
			.pipe(map(res => res.data));
	}
}
