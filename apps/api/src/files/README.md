# files

REST routes of the document cabinet. Each handler passes `params`, `query` and `body` through `contract(...)` and calls one use case of `packages/services/src/files`.

| File | Responsibility |
| --- | --- |
| `files.controller.ts` | `POST /spaces/:spaceId/files` (201), `POST /files/:fileId/complete`, `GET /spaces/:spaceId/files`, `GET /spaces/:spaceId/file-quota`, `GET /files/:fileId`, `GET /files/:fileId/download`, `DELETE /files/:fileId` (204), `POST /files/:fileId/restore`. The 30 per hour limit of `createFile` comes from the contract through `RateLimitGuard`. |
| `files.module.ts` | Nest module listing `FilesController`. |
