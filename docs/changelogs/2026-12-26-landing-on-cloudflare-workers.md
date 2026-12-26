# Landing en Cloudflare Workers

**Released:** 2026-12-26

## Summary

La landing es un sitio estático y ya no necesita un contenedor con nginx ni construirse en el servidor. Ahora la sirve un Worker de Cloudflare con assets estáticos, y GitHub Actions la construye y la publica. Un solo Worker atiende todos los dominios de la landing. El Worker solo interviene en lo que un archivo estático no resuelve: elegir el idioma de las rutas sin prefijo y responder el 404 en el idioma correcto.

## Added

- `worker` (landing): redirige `/`, `/privacy`, `/changelog` y `/gracias` al idioma de `Accept-Language`, y sirve el 404 según el prefijo de la ruta o esa cabecera. Con tests en `node:test`.
- `public/_headers` (landing): CSP y headers de seguridad, caché y CORS de los `.json` públicos.
- Workflow `deploy-landing.yml`: prueba, construye y publica en cada push a `main` que toque la landing o el lockfile.
- Scripts `preview:worker` y `deploy` en la landing, y `test:landing` en la raíz.

## Changed

- `contact-endpoint-check` (landing): compara el endpoint del formulario con la CSP de `public/_headers`.
- Una ruta sin barra final (`/en/privacy`) redirige con 307 en lugar de 301.

## Removed

- `Dockerfile`, `nginx.conf` y `security-headers.conf` de la landing, y `captain-definition-landing`.

## Migration

- El repositorio necesita los secrets `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` y la variable `PUBLIC_CONTACT_ENDPOINT`.
- Los dominios se asignan al Worker en el panel de Cloudflare. Un dominio nuevo también tiene que estar permitido en el CORS del servicio que recibe el formulario de la beta.

## Files of interest

- `apps/landing/wrangler.jsonc`
- `apps/landing/worker/locale-routing.ts`
- `apps/landing/public/_headers`
- `.github/workflows/deploy-landing.yml`

## Commits

- `0faf3aa1` — build(landing): serve the site from a cloudflare worker instead of nginx
- `fc962019` — ci(landing): deploy to cloudflare on every push to main
- `301408f0` — docs(rules): explain the landing worker and the second app domain
- `21383e3c` — ci(landing): read the contact endpoint from a repository variable
