# Descripción privada de los tags y arreglos en vistas guardadas, Rewind y buscador

**Released:** 2026-12-03

## Summary

Correcciones pequeñas posteriores a los tags de la comunidad. La descripción de un tag es una nota que su dueño escribe para sí mismo, así que deja de salir entre los favoritos del perfil. La descripción de una vista guardada no se podía borrar: la web mandaba `undefined` al vaciarla, que la API lee como "sin cambios", y el esquema no aceptaba `null`. Las vistas previas de las imágenes del Rewind no cargaban en producción porque la Content-Security-Policy no permitía `blob:`. El buscador espera un poco más antes de consultar, para no encadenar búsquedas mientras se escribe.

## Changed

- `profile-favorite-tags` (web): los tags favoritos del perfil se muestran como píldoras con su ícono y su color.
- `search-palette` (web): la espera antes de buscar (`SEARCH_DEBOUNCE_MS`) sube de 250 a 400 ms.

## Fixed

- `mood-tags` (API): `GET /users/:username/tags` ya no incluye la descripción de los tags. Solo sale en `GET /users/me/mood-tags` y en el export del dueño.
- Perfil público (web): los tags favoritos ya no muestran la descripción.
- `saved-filters` (API): `UpdateSavedFilterSchema` acepta `description: null` para borrar la descripción.
- `saved-filters` (web): vaciar la descripción de una vista, o dejarla solo con espacios, manda `null`. `UpdateSavedFilterDto` separa el tipo de edición del de creación.
- `security-headers.conf` (web): `img-src` permite `blob:`, que usan las vistas previas de las imágenes para compartir el Rewind.

## Commits

- `ea5e6d58` — fix(users): keep the private tag description out of a user's favorite tags
- `6b12bb36` — fix(public-profile): stop showing tag descriptions in favorite tags
- `07490be4` — docs(rules): explain why a tag description is private
- `77b0dfac` — style(public-profile): show favorite tags as rounded pills
- `61cf0ce1` — fix(web): allow blob: in img-src so the rewind share previews load
- `04d2525a` — fix(saved-filters): allow clearing a saved filter description with null
- `8993f064` — fix(saved-filters): send null to clear a saved view description
- `609ae77d` — perf(web): raise the search palette debounce to 400ms to avoid overlapping searches
