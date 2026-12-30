# Abrir un juego por su id externo

**Released:** 2026-12-30

## Summary

Un juego se puede encontrar con el id que tiene en otra fuente, sin conocer su code. La API devuelve una lista y no un solo juego, porque las variantes comparten id externo; la web redirige a la ficha si hay uno y deja elegir si hay varios. Solo busca entre los ids ya guardados en `GameExternals`: no consulta fuentes externas ni crea juegos.

## Added

- `games` (API): `GET /games/external/:source/:externalId`, con el mismo acceso que `GET /games/:code`. Acepta todas las fuentes de `EXTERNAL_SOURCES`, devuelve solo juegos activos y responde 404 si no hay ninguno.
- `external-game` (web): rutas `/games/<fuente>/:externalId` para RAWG, IGDB, Steam, HowLongToBeat, Metacritic y OpenCritic. La redirección reemplaza la entrada del historial, para que volver atrás no regrese a ella.

## Files of interest

- `apps/api/src/games/schemas/game-external-params.schema.ts`
- `apps/web/src/app/features/games/external-game/external-game.ts`
- `apps/web/src/app/app.routes.ts`

## Commits

- `aa4ada70` — feat(games): add endpoint to get games by external id
- `9fd8d602` — feat(web): open games from their external source id
