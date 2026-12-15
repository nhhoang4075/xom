# Object store adapters

Purpose: store uploaded files behind presigned PUT URLs, serve private files behind presigned GET URLs, and upload baked world assets. Development and tests write to local disk; staging and production use Cloudflare R2.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `disk.ts` | `DiskObjectStore` (options `DiskObjectStoreOptions`: `baseDir`, `apiOrigin`, `secret`, `clock`), `assertSafeKey(key)`, and `needsSignedGet(key)` (true for `spaces/{spaceId}/files/...` and `spaces/{spaceId}/recordings/...`, any letter case, so a case-insensitive disk cannot be used to skip it). | `ObjectStore` (`@xom/core/ports/object-store`) |
| `r2.ts` | `R2ObjectStore` (options `R2ObjectStoreOptions`): Cloudflare R2 adapter built on `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`. | `ObjectStore` |

## Disk store

- Development and tests only, as stated in `spec/06 §6`. `createObjectStore` refuses it unless `APP_ENV` is `dev` or `test`.
- Presigned URLs point at the dev route `/dev/objects/*` on `apiOrigin` and are signed with HMAC using `secret` (at least 16 characters, from `requireSecret`).
- Presigned GET URLs carry `expires`, `type`, `disposition` and `sig`. The HMAC covers `JSON.stringify(["GET", key, type, disposition, expiresAtMs])`, so changing any of them breaks the signature, and a `:` inside a value cannot move the boundary between two fields. `verifyGetSignature` rejects an expired or tampered URL. The dev route requires it for keys where `needsSignedGet` is true; profile photos stay readable without a signature.
- `readHead` opens the file and reads at most `maxBytes` from the start; it never loads the whole file.
- Each upload keeps a `.meta` file next to the object, so the `contentType` the client declared is the one served back. The type is not guessed from the file extension.
- Every key goes through `assertSafeKey` (no `..`, no leading or trailing `/`, no empty segment `//`, so two keys never name the same file), and the resolved path must stay inside `baseDir`. Otherwise the call throws `Path traversal attempt`.
- The clock comes from the `Clock` port.

## R2 store

- Used when `OBJECT_STORE=r2` (or by `bun run assets:publish` through `createR2ObjectStore`).
- Uses `@aws-sdk/client-s3` with `region: "auto"`, `forcePathStyle: true` and endpoint `https://{accountId}.r2.cloudflarestorage.com` (overridable via `R2_ENDPOINT`).
- `presignPut` and `presignGet` sign SigV4 URLs with `@aws-sdk/s3-request-presigner`, binding `Content-Type` on upload and `ResponseContentType` / `ResponseContentDisposition` on download.
- Presigned PUTs disable optional SDK checksum calculation and bind `Content-Type` into SigV4. Only `NoSuchKey` and `NotFound` count as a missing object; generic HTTP 404 errors propagate.
- `readHead` uses a `Range: bytes=0-(maxBytes-1)` `GetObjectCommand` and returns an empty `Uint8Array` on HTTP 416 (`InvalidRange`) for 0-byte objects and `null` only for `NoSuchKey` / `NotFound`.
- `put` uploads a `Uint8Array` with `ContentType` and optional `CacheControl`.
- `createR2ObjectStore` fails closed when `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (`requireSecret`) or the bucket env var (`R2_BUCKET` or `R2_ASSETS_BUCKET`) is missing.

## Testing

`test/object-store-contract.ts` checks: presigned PUT returns a URL and content-type headers, presigned GET returns a URL that expires after `ttlSeconds`, `head` and `readHead` return `null` for a missing object, `readHead` stops at `maxBytes`, `delete` of a missing object succeeds, a head and delete round trip, and traversal keys are rejected. Both `DiskObjectStore` (`test/adapters.test.ts`) and `R2ObjectStore` (`test/r2-object-store.test.ts`, with an offline mock S3 client) run this contract. The boot rules and the disk GET signature are in `test/adapters.test.ts` and `test/r2-object-store.test.ts`.
