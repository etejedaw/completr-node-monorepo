# Un solo dominio para la app

**Released:** 2026-12-26

## Summary

La app vuelve a servirse solo en `web.completr.app`. Servirla también en `completr.etejeda.dev` obligaba a tener un segundo host de la API y dos sesiones independientes, para un dominio que solo existe como marca. Ahora los dominios de `etejeda.dev` redirigen desde la configuración del despliegue, sin código en el repo. Reemplaza lo descrito en `2026-12-26-second-app-domain.md`.

## Removed

- `productionApiUrl` (web): la URL de la API vuelve a ser fija.
- CSP (web): el segundo host de la API en `connect-src`.
- `nginx.conf` (web): la redirección de `completr.app.etejeda.dev`.
- `refresh-cookie` (API): `COOKIE_DOMAIN` se aplica siempre, sin mirar el host de la petición.

## Migration

- `CORS_ORIGIN` de la API ya no necesita los dominios de `etejeda.dev`.

## Files of interest

- `apps/web/src/environments/environment.production.ts`
- `apps/api/src/auth/utils/refresh-cookie.util.ts`

## Commits

- `05341460` — refactor(auth): go back to a single refresh cookie domain
- `5cf25cef` — refactor(web): serve the app from a single domain
