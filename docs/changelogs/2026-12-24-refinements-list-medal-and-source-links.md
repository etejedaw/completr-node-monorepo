# Medalla de lista desde cuatro juegos y enlaces a las fuentes de datos

**Released:** 2026-12-24

## Summary

Ajustes pequeños e independientes. La medalla de lista completada no tenía mínimo, así que una lista de uno o dos juegos la mostraba enseguida; ahora exige cuatro. La regla vive en `earnsCompletionMedal` y, para aplicarla en la ficha del juego, la API devuelve el progreso en vez de un booleano. La ficha enlaza además a HowLongToBeat y OpenCritic cuando el juego tiene su id, y la landing nombra todas las fuentes de datos.

## Changed

- `list-completion` (web): `earnsCompletionMedal` exige al menos 4 juegos. Se aplica en las tarjetas, el detalle, la comparación de listas y la ficha del juego.
- `games` (API): las listas de un juego devuelven `progress` (`completed` y `total`) de quien pide, en lugar de `completed`.
- `game-external-links` (web): enlaces a HowLongToBeat y OpenCritic.
- `BetaSignup` (landing): "Datos de" / "Data from" con enlaces a RAWG, IGDB, HowLongToBeat y Metacritic, en una línea simple en vez de la pastilla que solo nombraba a RAWG.
- Tests (web): más margen de tiempo en las máquinas cargadas para el calendario y la lista de My Games, y el fallo simulado de juegos del admin ya no interfiere con la vista previa de filtros.

## Removed

- `list-detail` (web): indicador de completado que ya no se usaba.

## Files of interest

- `apps/web/src/app/shared/utils/list-completion.ts`
- `apps/web/src/app/features/games/game-detail/game-external-links.ts`
- `apps/api/src/games/services/games-profile.service.ts`
- `apps/landing/src/components/BetaSignup.astro`

## Commits

- `4d015b1a` — test(web): speed up the calendar test and tolerate loaded machines
- `438d6e1d` — test(admin): keep the simulated games failure away from the filter preview
- `4b232804` — feat(lists): require four games for the completed medal
- `0ab977d9` — refactor(lists): drop the unused completion flag
- `f343b597` — feat(games): link to HowLongToBeat and OpenCritic from the game page
- `0405075b` — feat(landing): credit all data sources in the about section
- `e2a3cf7b` — test(backlog): give the list assertions more time on a loaded machine
- `53490fe3` — feat(games): return the viewer's progress in the lists of a game
- `47d57cc8` — docs(api): describe the progress in the lists of a game
- `afc945f1` — feat(games): require four games for the completed medal on the game page
