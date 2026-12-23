# Users feature

Purpose: public profiles and the follow graph, and the development object store that stands in for cloud storage outside production.

## Files

| File | Responsibility |
| --- | --- |
| `users.controller.ts` | Public profile, spaces, owned wearables, followers, following, and follow / unfollow. |
| `dev-objects.controller.ts` | `PUT` and `GET` on `dev/objects/*`: a local file store for uploads signed by the disk store (spec/06 §6). |
| `users.module.ts` | Lists `UsersController`. `DevObjectsController` is registered in `app.ts`, and only when `APP_ENV` is not `production`. |

## Endpoints

| Route | Auth | Behaviour |
| --- | --- | --- |
| `GET /v1/users/:handle` | optional | Public profile by handle. |
| `GET /v1/users/:userId/spaces` | optional | Current memberships in `public` and `unlisted` spaces. Accepts `cursor` and `limit` (1–100, default 20). |
| `GET /v1/users/:userId/items` | optional | Public collection of owned wearables. Returns only `itemKey` for each wearable, without pagination. |
| `GET /v1/users/:userId/followers` | optional | Followers list. |
| `GET /v1/users/:userId/following` | optional | People or spaces that the user follows. |
| `POST /v1/follows` | user | Follow a user or a space. |
| `DELETE /v1/follows` | user | Unfollow a user or a space. |
| `PUT /dev/objects/*` | none (signature) | Saves an uploaded file after checking the HMAC signature, expiry and size. Body is raw binary, so the JSON-body check skips this path. |
| `GET /dev/objects/*` | none (signature for space files and recordings) | Reads a file from disk. Profile photos need no signature. Space files and recordings (`spaces/{spaceId}/files/...`, `spaces/{spaceId}/recordings/...`) need a valid, unexpired GET signature and are served with the signed `Content-Type` and `Content-Disposition` plus `X-Content-Type-Options: nosniff`; otherwise 403. |

## Dev object store rules

- `PUT` needs `expires`, `maxBytes` and `sig` in the query and a `Content-Type` header. A bad or expired signature is `forbidden`. A file over `maxBytes` (checked while streaming, then again at the end) is `file_too_large` (413).
- `GET` returns `not_found` for a missing key, and sends the stored content type.
- The routes do not exist in production (`test/api.test.ts` checks this and expects 404).

## Testing

`test/api.test.ts` covers profiles, space visibility and pagination, public wearable collections, follower counts, the settings merge, the photo upload lifecycle, and the production 404.
