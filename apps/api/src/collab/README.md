# Collab feature

Purpose: read the whiteboards of a space. Spec: `spec/05-api.md` collab row, `spec/_decisions.md` ("Whiteboard connection permission and `CollabDoc` data").

## Files

| File | Responsibility |
| --- | --- |
| `collab.controller.ts` | `GET /v1/spaces/:spaceId/collab-docs`: Bearer, any member or guest. Calls `listCollabDocs`. |
| `collab.module.ts` | Lists `CollabController`. |

## Notes

- Read only. The content syncs through apps/collab, which is the only writer of `collab_docs`; there is no create endpoint.
