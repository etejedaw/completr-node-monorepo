# Menú propio del admin y enlaces entre la app y la landing

**Released:** 2026-12-26

## Summary

La cuenta admin se usa para administrar, no para jugar, pero su menú mostraba Feed y Library, y todo la llevaba a `/feed`. Ahora tiene su propio menú y su inicio es `/admin/users`. El inicio por rol se decide en un solo lugar (`home-route`), y las redirecciones esperan al usuario cuando hay token pero aún no se conoce el rol, para no pasar por el feed. Solo cambia la navegación: las rutas siguen funcionando. Además, la landing enlaza a la app y la app a la landing, con las URL en la configuración en vez de escritas en los componentes.

## Added

- `home-route` y `home-redirect` (web): inicio según el rol, usado por la raíz, el logo, el login, las páginas de error, la aceptación de invitaciones y los guards de invitados.
- `SiteHeader`, `Hero` y `Footer` (landing): "Sign in" / "Iniciar sesión" hacia la raíz de la app, que decide sola si hay sesión. En el header desde 640 px; en pantallas más angostas, bajo el formulario del hero.
- `app-url-env.mjs` (landing): `PUBLIC_APP_URL` con `astro:env`, con un valor por defecto para `astro dev` y otro para el build.
- `attribution-footer` y `about` (web): enlace a la landing en otra pestaña.

## Changed

- `nav-sections` (web): el admin ve Admin, Discover y More, y en móvil Users, Games, Reports, Browse y More. Los moderadores conservan el menú completo.
- `onboarding-tour` y `help` (web): el tour no se abre solo para el admin ni se le ofrece en Help.
- `guest-shell` y `privacy-policy` (web): usan `environment.landingUrl`.
- `SiteHeader` (landing): los enlaces de sección aparecen desde 1024 px, porque con el enlace nuevo el header desbordaba a 768 px.

## Removed

- `app.routes` (web): la redirección interna a `feed`, que era inalcanzable.

## Files of interest

- `apps/web/src/app/core/utils/home-route.ts`
- `apps/web/src/app/core/guards/home-redirect.ts`
- `apps/web/src/app/layout/nav-sections.ts`
- `apps/landing/app-url-env.mjs`

## Commits

- `b016a8d5` — feat(web): resolve the home route by role in the root and guest redirects
- `ae96b2f8` — feat(layout): give the admin role its own menu, mobile tabs and tour steps
- `ed898c18` — feat(error-pages): send admins to their own home
- `2e061aa3` — feat(auth): land admins on their home after signing in or accepting an invite
- `82ca0aa4` — refactor(web): read the landing url from the environment
- `2c7294a5` — feat(web): link to the landing from the footer and about
- `73d47e74` — feat(landing): add a sign in link to the app
- `a17a5c51` — feat(help): hide the quick tour from admins
