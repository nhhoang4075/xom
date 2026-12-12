# Photos feature

Purpose: public reads of user profile photos from the private object store.

## Files

| File | Responsibility |
| --- | --- |
| `photos.controller.ts` | Validates the user photo key pattern, signs a 1-hour read with `ObjectStore`, and redirects with the public cache header. |
| `photos.module.ts` | Registers `PhotosController`. |

## Route

`GET /v1/photos/*key` is public and uses the default anonymous limit of 60 requests per minute per IP. Only `users/{userId}/photo/{uuidv7}.webp` and `.jpg` keys are signed, without a database read. Invalid keys return `not_found`. All space photo keys return `not_found` until image authorization for private spaces is decided (`TODO(spec/02 §2.3)`).

## Testing

`apps/api/test/photos.test.ts` covers key patterns, 404 responses, the signed redirect headers and expiry, and the local disk object-store redirect.
