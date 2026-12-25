# Actividad de tags y tags más usados en el Rewind

**Released:** 2026-12-24

## Summary

Etiquetar juegos aparece en Activity y el Rewind 2026 muestra los tags más usados del año. Como los dos llevan el nombre de su dueño, siguen la sección de privacidad `tag` y dejan fuera los juegos que solo tiene en privado, también del conteo. Los juegos etiquetados en un lapso de 60 minutos comparten una sola entrada por tag, para no llenar el feed. En el Rewind se cuentan los juegos distintos cerrados en el año, no la fecha en que se puso el tag, porque esa fecha se reiniciaba al guardar los tags de un juego.

## Highlights

- Actividad `games_tagged`: una entrada por tag cada 60 minutos.
- Hasta 5 tags más usados en el diseño 2026 del Rewind, sin depender de premium.
- Los dos siguen la sección `tag` y omiten los juegos solo privados.

## Added

- `activity` (API): tipo `games_tagged` con los modelos `ActivityTag` y `ActivityTagGame`, y `tag-activities.service`, que escribe bajo el lock `tag-activities:<userId>` y comprueba el tag actual del juego antes de registrar o quitar.
- `rewind` (API): `topTags`, hasta 5 tags presentes en al menos 2 juegos cerrados en el año. Cada foto congelada guarda su propia lista y el acceso se evalúa en vivo; sin acceso es `null`.
- `data-requests` (API): el export de datos personales incluye las actividades de tags.
- `tag-activity` (web): frase y portadas compartidas entre el feed y la actividad del perfil.
- Activity (web): filtro "Tags".
- Rewind (web): `rewind-2026-top-tags` en los highlights del diseño 2026.

## Changed

- `mood-tags` y `backlog` (API): registran la actividad al etiquetar desde sus endpoints. Renombrar o borrar un tag actualiza sus entradas en la misma transacción.
- Landing: política de privacidad 2.8 (es y en), que explica quién ve los tags en la actividad y en el Rewind.
- Help y Privacidad (web): la sección Tags explica que también decide sobre la actividad y el Rewind.

## Migration

- `20261224175653-create-activitytags-tables.js`: tablas `ActivityTags` y `ActivityTagGames`, con borrado en cascada. En producción se aplica con `npm run migrate:prod`.

Los Rewinds ya congelados no cambian: la lista ausente se lee como vacía.

## Files of interest

- `apps/api/src/activity/services/tag-activities.service.ts`
- `apps/api/src/rewind/services/rewind-tags.service.ts`
- `apps/api/src/rewind/utils/pick-top-tags.util.ts`
- `apps/web/src/app/shared/components/tag-activity/`
- `docs/rules.md` (activities de tags y `topTags`)

## Commits

- `06c84593` — feat(rewind): return the top tags of the games closed in the year
- `fc49c26e` — feat(rewind): show the top tags in the 2026 highlights
- `df900124` — docs(rules): document how the rewind top tags are counted and shown
- `124da3d6` — feat(activity): add the tables of the games tagged activity
- `2f24ad2f` — feat(activity): group tagged games in one activity that follows tag privacy
- `2ca16864` — feat(data-requests): include tagged games activities in the personal data export
- `c8d13ef9` — feat(feed): show tagged games activities in the feed and the profile
- `6d6bbc8b` — docs(activity): document the games tagged activity
- `17df8c34` — feat(activity): record the games tagged from the tag and backlog endpoints
- `5908ad62` — docs(privacy): explain who sees tags in the activity and the rewind
