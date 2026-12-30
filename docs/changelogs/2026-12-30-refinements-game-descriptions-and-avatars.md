# Refinamientos: descripciones traducidas y avatares

**Released:** 2026-12-30

## Summary

Dos correcciones independientes. `keepEnglishDescription` reconoce también los títulos traducidos de la ficha de Steam que RAWG pega dentro de una descripción, y el componente de avatar deja de provocar una advertencia de Angular al cargar.

## Fixed

- `games` (API): títulos como "Infos zum Spiel" o "Acerca del juego" abren un bloque en otro idioma, que se corta si queda inglés que conservar. Las URLs ya no cuentan al detectar el idioma.
- `ui-avatar` (web): advertencia de Angular al cambiar la imagen.

## Migration

- Para limpiar las descripciones ya guardadas está `clean:descriptions:*`, que sin `--apply` solo muestra lo que cambiaría.

## Files of interest

- `apps/api/src/games/utils/keep-english-description.util.ts`
- `apps/web/src/app/shared/ui/avatar/ui-avatar.ts`

## Commits

- `9516deec` — fix(ui): stop the angular warning when an avatar loads
- `5a58f0ef` — fix(games): cut translated steam sections from rawg descriptions
- `b8dbb2ca` — docs(rules): explain how translated steam headings are cut
