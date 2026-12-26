# App category layout

The Studio Panel page **Categories** controls the tabs and rows of the app's home. It is stored in the backend, and the app gets it with `GET /api/app/content` and `GET /api/app/categories`. The app does not sort or filter anything itself.

- Categories come in ascending `order`: position 1 first. A category that is not `Visible` is left out.
- A category shows its pinned titles first (`curatedTitleIds`, in that order), then the other titles filed under it, by app priority and then the newest first. A pinned title does not have to be filed under the category, and can be pinned in several.
- Only `Published` titles, and `Scheduled` ones whose time has come, are shown, and only those allowed for the active profile's age rating.
- Deleting a category keeps its titles; they are then without a category.

Admin API (admin session): `GET|POST /api/admin/categories`, `PATCH|DELETE /api/admin/categories/:id`, and `PUT /api/admin/categories/order` with `{ "categoryIds": ["…"] }`, which needs the ids of all categories and answers with the saved list.
