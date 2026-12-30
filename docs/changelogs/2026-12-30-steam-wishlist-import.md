# Importar la wishlist de Steam desde un CSV

**Released:** 2026-12-30

## Summary

Settings → Import library acepta también el CSV de una wishlist de Steam y añade esos juegos a Want to Get. Reutiliza la subida, la búsqueda de juegos, la cola y el registro de la importación de la biblioteca: lo que cambia según el tipo (lock, límite, cómo se añade y cómo se deshace) queda en un destino intercambiable, `importDestinationOf`, y el resto del proceso no sabe a dónde van los juegos. Cada entrada importada usa como id el de su fila en `LibraryImportRows`, así que deshacer sabe cuáles creó la importación sin una columna nueva.

## Highlights

- Los juegos nuevos van al final de Want to Get, en el orden del archivo, sin mover ni duplicar los que ya estaban.
- El límite del plan free se respeta también si el usuario añade juegos a mano durante la importación.
- Un archivo del otro tipo se rechaza antes de importar, y en la web basta con cambiar de opción para subirlo.
- Deshacer quita solo lo que añadió la importación, aunque la lista se haya reordenado después.

## Added

- `library-imports` (API): parámetro `type` (`library` o `wishlist`) al subir el archivo y error `LIBRARY_IMPORT_TYPE_MISMATCH` cuando las columnas son del otro tipo. Un archivo con solo `game` e `id` se acepta en los dos.
- `library-imports` (API): `GET /users/me/library-imports/latest` devuelve también el espacio usado y el límite de Want to Get.
- `wishlist` (API): `importWishlistEntries`, `removeWishlistEntries`, `withLockedWishlist` y `findWishlistUsage`.
- `settings-import` (web): selector Library / Wishlist, con los pasos, el enlace, el espacio libre y los textos de cada tipo.
- `help` (web): la sección Import explica la wishlist. La política de privacidad 2.9 la menciona en ambos idiomas.

## Changed

- `library-imports` (API): cada importación va bajo el lock de su destino, `game-shelf:<userId>` o `wishlist:<userId>`. Sigue habiendo una sola importación activa por usuario, y los cupos diarios se comparten entre los dos tipos.
- `library-imports` (API): una importación de wishlist no tiene sugerencias, porque el usuario todavía no tiene esos juegos.
- `wishlist` (API): `replaceWishlist` conserva el `id` y el `createdAt` de las entradas que siguen en la lista. Antes las recreaba con valores nuevos.

## Files of interest

- `apps/api/src/library-imports/services/library-import-destinations.service.ts`
- `apps/api/src/library-imports/services/library-import-file.service.ts`
- `apps/api/src/wishlist/wishlist.service.ts`
- `apps/web/src/app/features/settings/settings-import/import-copy.ts`

## Commits

- `6d680b70` — feat(wishlist): add and remove imported games under the wishlist lock
- `af30148c` — feat(library-imports): import a steam wishlist csv into want to get
- `a54a653f` — test(library-imports): cover the wishlist limit, order, retries and undo
- `8e693dee` — docs(api): document the wishlist import type
- `0b0814ab` — docs(rules): add the wishlist import rules
- `ed74c054` — feat(settings): import a steam wishlist into want to get
- `eeada449` — feat(help): explain how to import a steam wishlist
- `02cf2158` — docs(landing): explain steam wishlist imports in the privacy policy
