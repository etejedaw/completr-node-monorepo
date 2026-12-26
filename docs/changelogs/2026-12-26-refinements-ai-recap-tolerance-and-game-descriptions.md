# Tolerancia de largo en el recap con IA y descripciones solo en inglés

**Released:** 2026-12-26

## Summary

Ajustes independientes. Un recap con IA se descartaba entero si un texto pasaba su límite por pocos caracteres, y en los reintentos el modelo solía repetir el mismo largo. Ahora, cuando ya no habrá más intentos, se acepta un exceso de hasta un 15 %. Por otro lado, RAWG a veces mezcla traducciones en una misma descripción, y ahora se guarda solo el bloque en inglés cuando los demás llevan el nombre de su idioma como encabezado. Las mezclas sin ese encabezado, como las que empiezan con un título de Steam traducido ("Infos zum Spiel"), quedan igual.

## Added

- `ia` (API): `generateJson` acepta un schema de último recurso. El provider no sabe qué relaja y registra su uso en el log, sin los textos.
- `keep-english-description` (API): recorta los bloques en otros idiomas que llevan un encabezado propio. Ante la duda no corta, y una descripción sin inglés se conserva.
- `clean-game-descriptions` (API): script `clean:descriptions:dev` y `clean:descriptions:prod` para lo ya guardado. Sin `--apply` solo muestra lo que cambiaría.

## Fixed

- `rewind-recap` (API): un texto algo más largo que su límite ya no descarta el recap, tampoco si el reintento termina en timeout o en un error del proveedor.
- Tests (web): dos tests que fallaban en máquinas cargadas. El diálogo de compilaciones recorría todas las filas en cada búsqueda, y el de limpiar filtros del admin no esperaba a la búsqueda pendiente.

## Files of interest

- `apps/api/src/ia/json-retry.session.ts`
- `apps/api/src/rewind-recap/schemas/rewind-ai-recap.schema.ts`
- `apps/api/src/games/utils/keep-english-description.util.ts`
- `apps/api/scripts/clean-game-descriptions.ts`

## Commits

- `cbc923cb` — fix(games): keep only the english block of multilingual rawg descriptions
- `3dda6d5d` — feat(api): add script to clean multilingual game descriptions
- `3aafd04f` — docs(rules): explain how multilingual descriptions are cut
- `b04e2b50` — feat(ia): accept a last resort schema once json retries run out
- `0173e590` — fix(rewind): keep ai recaps whose texts slightly exceed their length limits
- `04f99c9f` — docs(rewind): document the last resort schema and the recap length tolerance
- `49dfea40` — test(games): fill the compilation dialog without scanning every row
- `53ffff01` — test(admin): wait for the debounced search before clearing the filters
- `f5dbb8b6` — fix(rewind): keep a tolerable ai recap when a retry fails
- `5168ca51` — docs(rules): explain the last resort schema on a failed retry
