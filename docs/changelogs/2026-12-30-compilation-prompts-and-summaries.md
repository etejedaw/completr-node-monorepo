# Continuar y cerrar una compilación

**Released:** 2026-12-30

## Summary

Al completar una run vinculada a una compilación, Completr ofrece añadir el siguiente juego o, si ya están todos terminados, cerrar la compilación con un resumen. El resumen es una run más de `Backlogs`, marcada con `isCompilationSummary`, que se ve en My Games y no cuenta en las métricas, porque sus partes ya suman sus juegos y sus horas. Sus horas no se guardan: se suman al leer, dentro de la misma consulta, así que corregir o reabrir una parte se refleja solo. Una compilación registrada a mano como una sola run no es un resumen y cuenta como siempre.

## Highlights

- Solo se sugiere el siguiente juego sin terminar en el orden de la compilación, nunca uno anterior.
- Para cerrar no importa el orden en que se jugaron las partes, y cuentan también las registradas sueltas.
- El resumen no suma en estadísticas, Rewind ni promedios de la comunidad.
- Quien ya tenía todas las partes terminadas puede crear el resumen desde el detalle de cualquiera de ellas.
- Los avisos se pueden desactivar desde el propio aviso o en Settings → Appearance.

## Added

- `backlog` (API): `GET /users/me/backlog/:backlogId/compilation-prompt` y `POST /users/me/backlog/:backlogId/compilation-summary`, con los errores `COMPILATION_SUMMARY_NOT_AVAILABLE` y `COMPILATION_SUMMARY_LOCKED`.
- `backlog` (API): las runs incluyen `isCompilationSummary` y `compilationPartsCount`, y el export de My Games suma la columna `isCompilationSummary`.
- `users` (API): preferencia `compilationPromptsEnabled`, activa por defecto.
- `compilation-prompts` (web): los dos diálogos y el servicio que decide cuándo consultar.
- `backlog-modal` (web): botón "Add compilation summary" en el detalle de una parte terminada. Funciona también con las sugerencias desactivadas.
- `core/services/interruptions` (web): cuenta los diálogos y formularios de reseña abiertos, para que el aviso espere su turno.
- `settings-appearance` (web): switch "Compilation suggestions". Help explica los avisos y el resumen.
- `data-requests` (API): la copia de datos personales incluye la marca del resumen y la preferencia.

## Changed

- `backlog` (API): el orden y los filtros por horas usan la suma en los resúmenes. En las lecturas públicas solo suman las partes públicas.
- `backlog` (API): de un resumen solo se editan `userRating`, `notes` e `isPublic`. Las acciones masivas lo omiten y actualizan el resto.
- `coop-runs` (API): un resumen no se puede vincular a una partida co-op.
- `swipe-actions` (web): el gesto hacia la izquierda se puede desactivar.

## Migration

- `20261230143136-add-compilation-prompts-enabled-to-users`: columna `compilationPromptsEnabled` en `Users`.
- `20261230143307-add-is-compilation-summary-to-backlogs`: columna `isCompilationSummary` en `Backlogs` e índice único parcial que impide dos resúmenes de la misma compilación por usuario.
- Una consulta nueva que cuente, sume o promedie runs debe filtrar `isCompilationSummary = false`. Detalle en `docs/rules.md`.

## Files of interest

- `apps/api/src/backlog/services/backlog-compilation.service.ts`
- `apps/api/src/backlog/utils/decide-compilation-prompt.util.ts`
- `apps/api/src/backlog/utils/effective-hours-sql.util.ts`
- `apps/web/src/app/features/backlog/compilation-prompts/compilation-prompts.ts`

## Commits

- `a0d3f882` — feat(games): add lookup of a compilation with its active parts
- `de70f38b` — feat(backlog): add compilation summary column and unique index
- `66ba9047` — feat(backlog): prompt to continue or finish a compilation
- `62acfedc` — feat(coop-runs): keep compilation summaries out of co-op runs
- `72f0d77b` — test(backlog): cover compilation prompts and summaries
- `04d53ae4` — docs(api): document compilation prompt and summary endpoints
- `72506d51` — docs(rules): explain how compilation summaries are read and counted
- `25b349cc` — feat(users): add compilation prompts preference
- `9d9652d9` — feat(web): save the compilation prompts preference
- `f2453e08` — feat(web): track open overlays and review forms as interruptions
- `8c4fd857` — feat(web): allow disabling left swipe actions
- `15659acf` — feat(backlog): label compilation summaries and hide actions that do not apply
- `4058e20d` — feat(backlog): offer the next game or a summary after completing a compilation run
- `569d542f` — feat(settings): add a switch for compilation suggestions
- `212be010` — docs(help): explain compilation suggestions and summaries
- `980d1ad2` — feat(data-requests): include compilation summaries and the prompts preference in the data export
- `53b388fd` — docs(rules): explain when the compilation prompt is shown
- `5c99839d` — feat(backlog): add the compilation summary from a finished run
- `4b4c0710` — docs(help): explain how to add a compilation summary later
- `e97cf025` — docs(rules): explain why a finished run offers the compilation summary
