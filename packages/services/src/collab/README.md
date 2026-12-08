# Collab use cases

| File | Exports | Responsibility |
| --- | --- | --- |
| `board-docs.ts` | `findBoard`, `loadBoardState`, `saveBoardState` | A board exists only when the name's item is a SpaceItem with the `whiteboard` function of the name's space. Saving upserts `collab_docs` (`created_at` stays from the first save) and then publishes one `collab.contributed` per contributor, with `zoneId` taken from the SpaceItem. `text_preview` is not written: the shape of the board inside the Yjs document is decided by the web. No permission check here. |
