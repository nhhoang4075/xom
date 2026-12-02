# Object store adapters

Purpose: store uploaded files behind presigned PUT URLs. Development and tests write to local disk; staging and production (R2) are not built yet.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `disk.ts` | `DiskObjectStore` (options `DiskObjectStoreOptions`: `baseDir`, `apiOrigin`, `secret`, `clock`), and `assertSafeKey(key)`. | `ObjectStore` (`@xom/core/ports/object-store`) |
| `r2.ts` | `R2ObjectStore`: placeholder for Cloudflare R2 or S3. | `ObjectStore` |

## Disk store

- Development and tests only, as stated in `spec/06 §6`. `createObjectStore` refuses it unless `APP_ENV` is `dev` or `test`.
- Presigned URLs point at the dev route `/dev/objects/*` on `apiOrigin` and are signed with HMAC using `secret` (at least 16 characters, from `requireSecret`).
- Each upload keeps a `.meta` file next to the object, so the `contentType` the client declared is the one served back. The type is not guessed from the file extension.
- Every key goes through `assertSafeKey`, and the resolved path must stay inside `baseDir`. Otherwise the call throws `Path traversal attempt`.
- The clock comes from the `Clock` port.

## R2 placeholder

- Meant for staging and production. Every method throws `R2ObjectStore is not implemented yet`, and so does the constructor.
- Because the constructor throws, `OBJECT_STORE=r2` fails at boot. This is deliberate: the app must not start with a store that cannot save files.

## Testing

`test/object-store-contract.ts` checks: presigned PUT returns a URL and content-type headers, `head` returns `null` for a missing object, `delete` of a missing object succeeds, a head and delete round trip, and traversal keys are rejected. The boot rules are in `test/adapters.test.ts` (`objectStore`).
