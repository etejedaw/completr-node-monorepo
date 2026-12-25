# Tags favoritos con sus juegos dentro del perfil

**Released:** 2026-12-24

## Summary

Tocar un tag favorito en un perfil llevaba a la página global del tag, donde no se veía qué juegos había puesto ese usuario. Ahora cada favorito se muestra en el perfil como una fila con su descripción y una vista previa de sus juegos, y abre `/user/:username/tags/:code`, con enlace a la página global. La descripción, privada desde el 2026-12-03, pasa a verla quien puede ver la sección `tag`, pero solo si el tag es favorito: marcarlo es lo que la publica. Un tag que existe y no es favorito responde el mismo 404 que uno inexistente, para que no se puedan descubrir los demás tags de un usuario probando nombres.

## Highlights

- Página de un tag favorito dentro del perfil de su dueño.
- Favoritos del perfil como filas con descripción y juegos.
- La descripción solo es visible en los tags favoritos y según la sección `tag`.

## Added

- `users` (API): `GET /users/:username/tags/:code/games`, solo para tags favoritos. Omite para los demás los juegos que el dueño solo tiene en privado, también del `total`.
- `user-tag-games` (web): página de un tag favorito en la ruta `/user/:username/tags/:code`.

## Changed

- `users` (API): `GET /users/:username/tags` devuelve la descripción y una vista previa de los juegos de cada favorito.
- `profile-favorite-tags` (web): filas con descripción y juegos en vez de píldoras.
- `tag-games-grid` e `inject-tag-games-pager` (web): se mueven a `shared` para usarse en `/tags` y en el perfil.
- `tag-create-dialog` y `tag-edit-dialog` (web): el campo de descripción indica quién puede leerla.
- Help (web) y política de privacidad de la landing (es y en): explican quién ve los juegos y la descripción de un tag favorito.

## Files of interest

- `apps/api/src/users/services/users-profile.service.ts`
- `apps/web/src/app/features/public-profile/user-tag-games/user-tag-games.ts`
- `apps/web/src/app/features/public-profile/components/profile-favorite-tags.ts`
- `docs/rules.md` (descripción de un tag y juegos de un favorito)

## Commits

- `cd849879` — feat(mood-tags): list the games of a favorite tag by user
- `a40ba363` — refactor(tags): move the tag games grid and pager to shared
- `17f9d404` — feat(public-profile): open favorite tags inside the profile
- `7b50acf1` — feat(tags): tell who can read a tag description
- `e9de8d46` — docs(help): explain who sees the games and description of favorite tags
- `8f51348d` — docs(privacy): explain who sees the description of a favorite tag
- `b6507220` — docs(api): add the games of a favorite tag
- `374610b0` — docs(rules): explain when a tag description is public
- `336aea95` — feat(mood-tags): return the description and a games preview with the favorite tags
- `c4c65ac5` — feat(public-profile): show the favorite tags as rows with their games
- `f2237b9e` — docs(help): explain that favorite tags show their games and description
- `7244999c` — docs(privacy): explain that favorite tags show their games and description
- `1a7a267d` — docs(api): add the games preview to the favorite tags
- `15dd2efd` — docs(rules): explain where a tag description is shown
