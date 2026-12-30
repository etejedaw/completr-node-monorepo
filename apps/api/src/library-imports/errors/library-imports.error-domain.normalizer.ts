import { buildErrorDomainNormalizer } from "../../common/errors/build-error-domain-normalizer";
import { libraryImportsServiceToDomainMapper } from "./library-imports.service-to-domain.mapper";

export const libraryImportsErrorDomainNormalizer = buildErrorDomainNormalizer(
	libraryImportsServiceToDomainMapper
);
