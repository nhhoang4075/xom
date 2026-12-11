# Collab feature

Purpose: read the whiteboards of a space and share one whiteboard Library per xóm. Spec: `spec/05-api.md` collab rows, `spec/_decisions.md` ("Whiteboard connection permission and `CollabDoc` data").

## Files

| File | Responsibility |
| --- | --- |
| `collab.controller.ts` | `GET /v1/spaces/:spaceId/collab-docs`: Bearer, any member or guest. Calls `listCollabDocs`. |
| `collab.controller.ts` (Library) | `GET` and `PUT /v1/spaces/:spaceId/whiteboard-library`: Bearer; read by any member or guest, write by owner/admin/member. Call `getWhiteboardLibrary` and `updateWhiteboardLibrary`. `PUT` reads a body of up to 1 MiB (`app.ts` raises the JSON limit for this route only; larger answers 413 `payload_too_large`). |
| `board-pages.controller.ts` | Whiteboard pages (F-COL-07): `GET`/`POST /v1/spaces/:spaceId/board-pages` (201), `PATCH`/`DELETE /v1/board-pages/:boardPageId` (204), `POST /v1/board-pages/:boardPageId/duplicate` (201), `PUT /v1/space-items/:spaceItemId/board-page` and `POST /v1/space-items/:spaceItemId/board-page/open` (200). Bearer; guests only read. Passes the `COLLAB` gateway to the use cases. |
| `collab.module.ts` | Lists `CollabController` and `BoardPagesController`. |

## Notes

- Whiteboards are read only here. The content syncs through apps/collab, which is the only writer of `collab_docs`; there is no create endpoint.
- The api reaches apps/collab only through the `CollabGateway` port (open connections of a doc, copy a doc). `createAdapters` wires `HttpCollabGateway` when `COLLAB_INTERNAL_URL` and `COLLAB_INTERNAL_SECRET` are set, otherwise `UnreachableCollabGateway`: every page counts as in use (writes that need a free page answer 409) and duplicate answers 503 `unavailable`. See `_decisions.md` "Whiteboard pages per xóm".
