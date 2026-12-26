import { type DomainError } from "../../common/errors/domain-error";
import { ServiceError } from "../../common/errors/service-error";
import * as listDomainError from "../../lists/errors/lists.domain-error";
import * as userDomainError from "./users.domain-error";

export function usersServiceToDomainMapper(
	error: unknown,
	correlationId: string
): DomainError {
	if (!(error instanceof ServiceError)) throw error;

	const context = { ...error.serviceError, correlationId };

	if (error.code === "USER_UNIQUE_CONSTRAINT")
		return userDomainError.userAlreadyExists(context);

	if (error.code === "USER_VALIDATION_ERROR")
		return userDomainError.userValidation(context);

	if (error.code === "USER_NOT_FOUND")
		return userDomainError.userNotFound(context);

	if (error.code === "USER_PRIVATE")
		return userDomainError.userPrivate(context);

	if (error.code === "USER_LIST_NOT_FOUND")
		return listDomainError.listNotFound(context);

	if (error.code === "USER_THEME_FORBIDDEN")
		return userDomainError.userThemeForbidden(context);

	if (error.code === "USER_LARGE_PAGES_FORBIDDEN")
		return userDomainError.userLargePagesForbidden(context);

	if (error.code === "USER_DELETE_FORBIDDEN")
		return userDomainError.userDeleteForbidden(context);

	return userDomainError.userInternalError(context);
}
