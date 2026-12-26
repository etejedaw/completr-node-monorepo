# Resumen de una lista y medalla más visible

**Released:** 2026-12-26

## Summary

El detalle de una lista muestra cuánto toma completarla. El cálculo se hace en la web, sobre los juegos ya cargados y con el score y la duración que la lista congeló, así que cambia al instante al añadir o quitar un juego y no necesita un endpoint. La medalla de lista completada pasa a ocupar el alto del bloque de progreso, a la derecha de la barra.

## Added

- `list-summary` (web): tiempo total, tiempo por juego y score promedio en el hero de la lista. La fuente de cada dato aparece al pasar el mouse. Los juegos sin dato no cuentan y, si falta alguno, se indica cuántos sí. Una métrica sin datos no se muestra.

## Changed

- `progress-meter` (web): la medalla sale del contador y se muestra más grande al final de la barra.

## Files of interest

- `apps/web/src/app/features/lists/components/list-summary/list-summary.ts`
- `apps/web/src/app/shared/components/progress-meter/progress-meter.ts`

## Commits

- `ecdc3474` — feat(lists): add time and score summary to the list detail
- `1ef216ab` — style(lists): move the list summary into the hero without a box
- `eba3a660` — style(lists): enlarge the completion medal and place it after the progress bar
