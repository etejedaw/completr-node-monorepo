# Filtrar My Games por compañeros de co-op

**Released:** 2026-12-30

## Summary

El panel de filtros de My Games suma "Played with", que muestra lo jugado con una o varias personas. Las opciones salen de las runs compartidas y no de los usuarios seguidos, porque dejar de seguir a alguien no borra las partidas jugadas juntos. El filtro viaja con ids y no con usernames, así que una vista guardada sigue funcionando si la persona cambia el suyo.

## Highlights

- Elegir varias personas muestra lo jugado con cualquiera de ellas.
- Funciona también en las vistas guardadas, sus estadísticas y el export.

## Added

- `backlog` (API): parámetro `coop_with`, con ids separados por coma.
- `coop-runs` (API): `GET /users/me/coop-partners`, que lista a las personas con runs compartidas.
- `backlog` (web): selector "Played with" en el panel de filtros, guardado en la URL.
- `option-picker` (web): el selector múltiple puede mostrar avatares.

## Fixed

- `saved-view-card` (web): la tarjeta de una vista guardada no mostraba el filtro de co-op.

## Files of interest

- `apps/api/src/backlog/utils/build-backlog-where.util.ts`
- `apps/api/src/backlog/services/backlog-coop.service.ts`
- `apps/web/src/app/features/backlog/backlog-list/inject-coop-partners.ts`

## Commits

- `f42d7452` — feat(backlog): filter the library by co-op partners
- `df92ecec` — feat(coop-runs): add endpoint to list co-op partners
- `2c4a734e` — feat(ui): show avatars in the multi option picker
- `b814af77` — feat(backlog): add played with picker to the filters panel
- `ce128d1c` — fix(saved-filters): show the co-op filter on saved view cards
- `a8dbd011` — docs(rules): record how the co-op partner filter works
