import { type UserRole } from "../models/user.model";

export const MEMBER_HOME = "/feed";
export const ADMIN_HOME = "/admin/users";
export const SELF_RESOLVING_HOME = "/";

export function homeRouteFor(
	role: UserRole | undefined,
	memberHome = MEMBER_HOME
): string {
	return role === "admin" ? ADMIN_HOME : memberHome;
}

export function homeLinkFor(role: UserRole | undefined): string {
	return role ? homeRouteFor(role) : SELF_RESOLVING_HOME;
}
