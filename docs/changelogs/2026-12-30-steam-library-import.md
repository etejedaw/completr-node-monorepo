# Importar la biblioteca de Steam desde un CSV

**Released:** 2026-12-30

## Summary

Desde Settings → Import library se sube el CSV de una biblioteca de Steam y la API añade esos juegos a My Shelf en segundo plano, sin crear runs. Cada juego se busca primero en el catálogo, por id de Steam y por nombre exacto; los que faltan se consultan en IGDB por lotes con el id de Steam, y solo lo que IGDB no conoce se busca por nombre en RAWG y en IGDB. Ese orden deja la cuota mensual de RAWG casi intacta. Las copias y el resultado de sus filas se guardan en la misma transacción, bajo el lock de la estantería, así que un reinicio a mitad continúa sin duplicar y el límite del plan free se respeta. Con un archivo real de 1.387 juegos, el catálogo vacío e IGDB real, la importación tardó cerca de un minuto.

## Highlights

- Una importación a la vez en toda la API, en una cola que se reanuda al arrancar.
- Registro fila por fila, con filtros, descarga, reintento y elección manual del juego.
- Deshacer quita solo lo que añadió la importación y conserva lo que el usuario editó después.
- El id de Steam de un juego solo se guarda si IGDB lo confirma, porque el CSV se puede editar.

## Added

- `library-imports` (API): módulo nuevo con los endpoints de `/users/me/library-imports` (subir, última importación, filas, descarga, reintentar, candidatos, resolver, deshacer y sugerencias), un parser CSV propio y la cola. El archivo admite 1 MB y 5.000 filas.
- `library-imports` (API): cupos de 5 subidas y 5 reintentos por usuario cada 24 h, y un máximo de 200 títulos buscados en RAWG por importación.
- `games` (API): `findLibraryGamesInCatalog` y `findLibraryGamesOnline`. Dos juegos con el mismo nombre no se enlazan si su año no concuerda, una fuente caída no cuenta como "no encontrado" y un pack que no está en el catálogo no se crea.
- `igdb` (API): `findGamesBySteamIds`, que consulta varios ids de Steam en una sola petición.
- `jobs` (API): `requestPopulateExternalData` lanza el job de notas y duraciones cuando termina el que esté corriendo, con el mismo tope de 200 juegos que la corrida nocturna.
- `data-requests` (API): las importaciones y sus filas entran en la copia de datos personales.
- `settings-import` (web): subida, visibilidad en el perfil, espacio libre en My Shelf, progreso, registro, deshacer y los juegos importados con mejor Ratio que no están en My Games.
- `help` (web): sección Import. Política de privacidad 2.9, en ambos idiomas.

## Changed

- `game-shelf` (API): `registerGameShelf` comparte el cálculo del límite con la importación. Su comportamiento no cambia.
- `proxy.conf.json` (web): `ng serve` manda `/share` a `localhost:3000`, el puerto por defecto de la API.

## Migration

- `20261230044156-create-library-imports-tables.js` crea `"LibraryImports"` y `"LibraryImportRows"`. Se aplica antes de desplegar la API, porque la cola las lee al arrancar y la copia de datos personales las incluye.

## Files of interest

- `apps/api/src/library-imports/services/library-import-processor.service.ts`
- `apps/api/src/library-imports/services/library-import-queue.service.ts`
- `apps/api/src/library-imports/services/library-imports.service.ts`
- `apps/api/src/games/services/games-library-online.service.ts`
- `apps/web/src/app/features/settings/settings-import/settings-import.ts`

## Commits

- `e1b2bec9` — feat(igdb): find games by steam id in batches
- `eff112a0` — refactor(games): extract the searchable igdb game check
- `0cae644c` — feat(games): match steam library games against the catalog, igdb and rawg
- `5d8da1d0` — feat(web): add the library imports service and models
- `23aae424` — feat(web): explain library import errors
- `81470922` — feat(settings): import a steam library into my shelf
- `d7369a24` — feat(help): explain how to import a steam library
- `c81d11b9` — feat(game-shelf): add and remove imported copies under the shelf lock
- `3916142f` — feat(jobs): request external data after the active run ends
- `76203a49` — feat(library-imports): add the library import tables
- `60967db5` — feat(library-imports): import a steam library csv into my shelf
- `05de4f88` — test(library-imports): cover uploads, processing, retries and undo
- `2b273183` — feat(data-requests): include library imports in the personal data export
- `b21ea58d` — docs(api): document the library import endpoints
- `e00093fd` — refactor(web): name the daily import and retry limits by error code
- `187bb6d9` — docs(landing): explain steam library imports in the privacy policy
- `c5807eae` — docs(rules): add the library import rules
- `21adb50f` — fix(games): look for the title when igdb links a steam id to another pack
- `31cc1976` — fix(web): proxy shared links to the default api port in local
