# Corrida nocturna de datos externos e ids desde Wikidata

**Released:** 2026-12-25

## Summary

Las notas, las duraciones y los ids externos que faltan se buscan solos cada noche, sin que un admin lance el job. A las 04:00 de America/Santiago corre primero `complete_external_ids`, un job nuevo que completa en lote desde Wikidata los ids de HLTB, OpenCritic, Steam y Metacritic, y después `populate_external_data`, que así aprovecha los ids recién encontrados. `populate_external_data` deja de detenerse entero cuando falla una fuente: pausa solo esa y sigue con las demás, porque detener todo dejaba al mismo juego primero en la corrida siguiente. Al emparejar ids, ante la duda no se guarda nada: un enlace a otro juego es peor que no tener enlace y traería notas o duraciones ajenas.

## Highlights

- Corrida nocturna de hasta 200 juegos, con dos reintentos solo si alguna causa fue temporal.
- Job `complete_external_ids`, también disponible desde Admin → Jobs.
- Una fuente bloqueada o con rate limit se pausa sin detener a las demás.

## Added

- `jobs` (API): `nightly-external-data.scheduler`, por el mismo camino que la corrida manual, de modo que nunca hay dos a la vez.
- `jobs` (API): job `complete_external_ids` y su endpoint `POST /admin/jobs/complete-external-ids`.
- `games` (API): `games-external-ids.service` y `resolve-external-id`, que emparejan por slug de RAWG, título y año de lanzamiento. Nunca reemplazan un id existente.
- `wikidata` (API): búsqueda de juegos en lotes por slug de RAWG y por título. Las consultas largas van por POST.
- `game-external` (API): inserción de ids que faltan sin tocar los existentes.
- `external-data-attempts` (API): borrado de varios intentos a la vez, para que un id nuevo de HLTB o Metacritic se use sin esperar los 30 días.
- `NIGHTLY_EXTERNAL_DATA_ENABLED` (API): activa o apaga la corrida nocturna.
- Admin → Jobs (web): "Find missing external links".

## Changed

- `jobs` (API): `populate_external_data` pausa la fuente con bloqueo, rate limit, credenciales inválidas o tres fallos seguidos, y solo falla si todas quedan en pausa. Los juegos que solo esperan a una fuente en pausa no gastan el límite.
- `games` (API): una página con estructura inesperada se registra como intento del juego.

## Fixed

- `scraping` (API): la página "Client Challenge" que HowLongToBeat sirve con status 200 se reconoce como bloqueo. Antes parecía un cambio de estructura del sitio. Mientras HowLongToBeat la siga sirviendo, no se obtienen duraciones nuevas de esa fuente.

## Migration

Sin migraciones de base de datos. Sin valor en `NIGHTLY_EXTERNAL_DATA_ENABLED`, la corrida nocturna queda activa solo con `NODE_ENV=prod`. El programador supone una sola instancia de la API.

## Files of interest

- `apps/api/src/jobs/nightly-external-data.scheduler.ts`
- `apps/api/src/jobs/jobs.service.ts`
- `apps/api/src/jobs/utils/find-external-data-pause.util.ts`
- `apps/api/src/games/services/games-external-ids.service.ts`
- `apps/api/src/games/utils/resolve-external-id.util.ts`
- `apps/api/src/wikidata/wikidata.provider.ts`
- `docs/rules.md` (corrida nocturna, fuentes en pausa e ids externos)

## Commits

- `63be7751` — feat(jobs): pause only the failing source while filling external data
- `ac27ba83` — feat(api): add the setting that enables the nightly external data run
- `2cbc3f0b` — feat(jobs): fill missing external data every night with retries
- `76fa9342` — feat(wikidata): look up games in batches by rawg slug and title
- `1f0b8860` — feat(game-external): insert missing external ids without touching existing ones
- `c3a21a76` — feat(external-data-attempts): clear several attempts at once
- `9da2e969` — feat(games): resolve external ids of any source from slug, title and release year
- `4a5d8272` — feat(games): complete missing external ids from wikidata
- `844e2163` — feat(jobs): find missing external ids from admin and before the nightly run
- `b987eab6` — feat(admin): add the job that finds missing external links
- `a7cdc1fe` — docs(api): describe the external ids job and the paused sources
- `589d9b21` — docs(rules): explain the nightly run, the paused sources and the external id matching
- `dae7d6d0` — fix(scraping): treat the client challenge page as a block
- `f9e2612c` — docs(rules): explain the howlongtobeat bot check
