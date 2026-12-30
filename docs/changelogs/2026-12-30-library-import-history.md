# Historial de importaciones

**Released:** 2026-12-30

## Summary

Settings → Import library guarda un historial con todas las importaciones del usuario, de biblioteca y de wishlist, y cada una tiene su propia página. Antes solo se podía ver la última. El registro de juegos, el reintento y la opción de deshacer pasan a la página de cada importación, y la pantalla principal queda para subir archivos, ver el progreso y abrir el historial.

## Highlights

- Cualquier importación anterior se puede abrir, revisar, reintentar o deshacer desde su página.
- El aviso de importación terminada sale solo en el dispositivo que la subió o la reintentó, y el resultado queda siempre en el historial.
- Salir de Settings no cancela una subida ni un reintento.

## Added

- `library-imports` (API): `GET /users/me/library-imports`, paginado, y `GET /users/me/library-imports/:importId`.
- `settings-import` (web): panel Import history y página de detalle por importación.
- `core/services/library-imports-notice` (web): recuerda por usuario, en `localStorage`, qué importación debe avisar al terminar.

## Changed

- `library-imports` (API): el historial se ordena por `queuedAt`, así que una importación reintentada vuelve al primer puesto.
- `settings-import` (web): el formulario siempre empieza en Library, en vez de recordar el tipo de la última importación.
- `help` (web): la sección Import apunta al historial.

## Fixed

- `settings-import` (web): advertencia de Angular al pasar de una importación a otra.

## Files of interest

- `apps/api/src/library-imports/services/library-imports.service.ts`
- `apps/web/src/app/core/services/library-imports-notice.ts`
- `apps/web/src/app/features/settings/settings-import/components/import-history-panel.ts`
- `apps/web/src/app/features/settings/settings-import/components/import-detail.ts`

## Commits

- `9602a657` — feat(api): add library import history and detail endpoints
- `20c5478b` — docs(api): document the library import history endpoints
- `411ac7e5` — feat(library-imports): read the import history and remember the import to notify
- `6371a86f` — feat(settings): add an import history with a page for each import
- `32ae230a` — docs(help): point import results to the import history
- `fb084cce` — docs(rules): record how the import notice and history order work
- `3c03230e` — fix(settings): always start the import form on the library
- `2bb48f90` — fix(settings): stop the angular warning when switching imports
