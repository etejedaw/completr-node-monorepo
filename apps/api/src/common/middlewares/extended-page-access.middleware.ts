import { type NextFunction, type Request, type Response } from "express";

import { resolvePremiumAccess } from "../../premium-access/services/premium-access.service";
import { MAX_PAGE_SIZE } from "../constants/pagination.constants";
import * as commonDomainError from "../errors/common.domain-error";
import { type RequestUser } from "../interfaces/request-user.interface";
import { type PaginationQuery } from "../schemas/pagination-query.schema";

export async function extendedPageAccessMiddleware(
	request: Request,
	_response: Response,
	next: NextFunction
) {
	const { limit } = request.locals.query as PaginationQuery;
	const user = request.locals.user as RequestUser;

	if (limit !== undefined && limit > MAX_PAGE_SIZE) {
		const premiumAccess = await resolvePremiumAccess(
			user,
			"pagination.extended"
		);
		if (!premiumAccess.allowed) throw commonDomainError.pageSizePremium();
	}

	return next();
}
