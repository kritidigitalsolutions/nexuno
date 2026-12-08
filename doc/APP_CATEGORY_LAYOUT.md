# App category layout

The Categories page controls the intended order, visibility, and content of app categories. In the localhost demo, category settings persist in the browser and the published title counts use the same catalog. This is not a publication to the live app.

## Catalog behavior

- Sort categories by ascending `order` (1 first). Omit categories whose `state` is not `Visible`.
- `contentMode: "automatic"` uses titles with a matching primary `categoryId`. Legacy records without a mode are automatic.
- `contentMode: "manual"` uses the ordered `titleIds` list. This does not change a title's primary category and allows the same title in several app categories.
- Show only `Published` titles. Ignore duplicate and missing IDs.

## Production integration

This checkout does not include the consumer app or protected category/catalog routes in the bundled backend. Until those are connected, edits are local only.

An authenticated admin API should persist the existing category CRUD fields plus `contentMode` and `titleIds`. The admin client sends `PUT /admin/categories/order` with `{ "categoryIds": ["…"] }`. The API should validate the complete list, reject stale or duplicate IDs, atomically write contiguous ranks, and return the complete saved category records. The consumer app should read the saved layout from its catalog service and apply the visibility and publishing rules above. Do not expose draft records through public reads.
