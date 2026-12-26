# Segundo dominio de la app

**Released:** 2026-12-26

## Summary

La app también se sirve en `completr.etejeda.dev`, con la misma instancia de la web y de la API. La cookie de refresh es `SameSite=Lax`, así que el navegador no la guarda ni la envía entre sitios distintos. Por eso cada dominio de la web llama a la API por un host de su mismo sitio, y la sesión de cada uno es independiente.

## Added

- `productionApiUrl` (web): elige la URL de la API según el hostname en que se abrió la app.
- `nginx.conf` (web): `completr.app.etejeda.dev`, el dominio por defecto de CapRover, redirige a `completr.etejeda.dev`. Ahí `/ngsw.json` responde 404 para que se desinstale el service worker de quien ya lo tenía.

## Changed

- `refresh-cookie` (API): `COOKIE_DOMAIN` se aplica solo si la petición llegó por ese dominio. En cualquier otro host, la cookie queda atada a él.
- CSP (web): `connect-src` incluye el segundo host de la API.

## Migration

- `CORS_ORIGIN` de la API tiene que incluir `https://completr.etejeda.dev`, y el host de la API en `etejeda.dev` tiene que responder sin redirigir.

## Files of interest

- `apps/api/src/auth/utils/refresh-cookie.util.ts`
- `apps/web/src/environments/production-api-url.ts`
- `apps/web/nginx.conf`

## Commits

- `a2e23473` — fix(auth): share the refresh cookie only within the configured domain
- `1b69fc1d` — feat(web): call the api through the domain that serves the app
- `0ba1e136` — feat(web): redirect the default caprover domain to completr.etejeda.dev
