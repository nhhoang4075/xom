# Photos feature

Purpose: reads of user profile, space and post photos from the private object store.

## Post photos

`users/{userId}/posts/{uuidv7}.webp` and `.jpg` take an optional Bearer token. The controller answers 404 unless the viewer uploaded the photo or can read a post that holds it, and redirects with `Cache-Control: private, max-age=1800`.

## Files

| File | Responsibility |
| --- | --- |
| `photos.controller.ts` | Validates the user photo key pattern, signs a 1-hour read with `ObjectStore`, and redirects with the public cache header. |
| `photos.module.ts` | Registers `PhotosController`. |

## Route

`GET /v1/photos/*key` is public and uses the default anonymous limit of 60 requests per minute per IP. It signs exact `users/{userId}/photo/{uuidv7}.webp` and `.jpg` keys, and exact `spaces/{spaceId}/photo/{uuidv7}.webp` and `.jpg` keys, without a database read or per-space authorization. The key extension determines whether the signed content type is WebP or JPEG. Invalid keys return `not_found`.

## Testing

`apps/api/test/photos.test.ts` covers key patterns, invalid-key 404 responses, signed redirect headers and expiry, and the local disk object-store redirects for user and space photos.
