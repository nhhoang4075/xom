# Collab feature

Purpose: read the whiteboards of a space and share one whiteboard Library per xóm. Spec: `spec/05-api.md` collab rows, `spec/_decisions.md` ("Whiteboard connection permission and `CollabDoc` data").

## Files

| File | Responsibility |
| --- | --- |
| `collab.controller.ts` | `GET /v1/spaces/:spaceId/collab-docs`: Bearer, any member or guest. Calls `listCollabDocs`. |
| `collab.controller.ts` (Library) | `GET` and `PUT /v1/spaces/:spaceId/whiteboard-library`: Bearer; read by any member or guest, write by owner/admin/member. Call `getWhiteboardLibrary` and `updateWhiteboardLibrary`. `PUT` reads a body of up to 1 MiB (`app.ts` raises the JSON limit for this route only; larger answers 413 `payload_too_large`). |
| `collab.module.ts` | Lists `CollabController`. |

## Notes

- Whiteboards are read only here. The content syncs through apps/collab, which is the only writer of `collab_docs`; there is no create endpoint.
