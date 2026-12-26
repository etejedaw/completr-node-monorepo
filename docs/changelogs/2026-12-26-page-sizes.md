# Tamaños de página estándar y páginas más largas con premium

**Released:** 2026-12-26

## Summary

Cada vista definía su propio tamaño de página. Ahora todos viven en `page-sizes.ts`, uno por tipo de vista. Las listas propias muestran 50 elementos, o 100 con acceso a `pagination.extended`, y quien tiene ese acceso puede volver a 50. El tamaño lo decide la web y la API acepta hasta 100 para todos, porque el calendario de My Games pide 100 a la misma ruta. Una primera versión de esta entrega daba 150 a premium con un control de acceso en cada lista; se descartó antes de publicarse porque 150 filas eran demasiadas, y con ella se fue ese control.

## Added

- `premium-access` (API): feature `pagination.extended`, que se puede conceder y promocionar como las demás.
- `users` (API): `largePagesEnabled` en `GET` y `PATCH /users/me` y en la copia de datos personales. Cambiarla sin acceso responde 403 `USER_LARGE_PAGES_FORBIDDEN`; el valor se conserva cuando el acceso termina.
- `inject-own-list-pager` (web): paginación común de las siete listas propias. Espera al usuario en vuelo para cargar una sola vez y, si el tamaño cambia, vuelve a la página que contiene la primera fila visible.
- `settings-appearance` (web): opción "Larger pages", visible solo con acceso.

## Changed

- Listas propias: de 100 a 50 sin `pagination.extended`; con acceso siguen en 100.
- Browse filtrado y colecciones y backlog del perfil público: 48.
- Listas, sagas, tags y seguidores: 24. Admin: 50, también en las solicitudes de datos.
- `favorites-view` (web): sale del modo de reordenar si la página deja de contener todos los favoritos, porque guardar un orden parcial borraría el resto.
- `auth` (web): una respuesta tardía de `loadUser` ya no pisa una preferencia recién guardada.

## Migration

- `20261226043214-add-large-pages-enabled-to-users.js` agrega `"Users"."largePagesEnabled"` (`BOOLEAN NOT NULL DEFAULT true`). Se aplica antes de desplegar la API, porque el modelo ya lee la columna.

## Files of interest

- `apps/web/src/app/shared/constants/page-sizes.ts`
- `apps/web/src/app/shared/utils/inject-own-list-pager.ts`
- `apps/web/src/app/core/services/own-list-page-size.ts`
- `apps/api/src/users/services/users.service.ts`

## Commits

- `ef81fd73` — feat(premium): add the extended pagination feature
- `16218e87` — feat(users): add the large pages preference
- `4cfee5a5` — feat(api): allow pages of 150 in the own lists with premium access
- `087cab75` — feat(api): raise bulk actions and favorites reordering to 150 ids
- `7032cc38` — refactor(web): define page sizes in one place and standardize them
- `90a1e135` — feat(web): paginate the own lists by 150 with premium access
- `b773f7b3` — feat(settings): add the page size option to appearance
- `1a5cbe79` — docs(rules): explain the own lists page size and the bulk limit
- `a4fb13f4` — test(favorites): find the reorder button without walking every card
- `2a9035a4` — refactor(api): keep pages and bulk actions at 100 items for everyone
- `a012ac5d` — docs(rules): explain that the web decides the own lists page size
- `b23ecf34` — feat(web): paginate the own lists by 50, or 100 with premium access
- `a26eafd5` — style(settings): show the page size option as a single row
- `05586451` — test(queue): size the paged queue from the shared page size
