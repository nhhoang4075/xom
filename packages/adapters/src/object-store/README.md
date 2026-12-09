# Object store adapters

Purpose: store uploaded files behind presigned PUT URLs and serve private files behind presigned GET URLs. Development and tests write to local disk; staging and production (R2) are not built yet.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `disk.ts` | `DiskObjectStore` (options `DiskObjectStoreOptions`: `baseDir`, `apiOrigin`, `secret`, `clock`), `assertSafeKey(key)`, and `needsSignedGet(key)` (true for `spaces/{spaceId}/files/...`, any letter case, so a case-insensitive disk cannot be used to skip it). | `ObjectStore` (`@xom/core/ports/object-store`) |
| `r2.ts` | `R2ObjectStore`: placeholder for Cloudflare R2 or S3. | `ObjectStore` |

## Disk store

- Development and tests only, as stated in `spec/06 §6`. `createObjectStore` refuses it unless `APP_ENV` is `dev` or `test`.
- Presigned URLs point at the dev route `/dev/objects/*` on `apiOrigin` and are signed with HMAC using `secret` (at least 16 characters, from `requireSecret`).
- Presigned GET URLs carry `expires`, `type`, `disposition` and `sig`. The HMAC covers `JSON.stringify(["GET", key, type, disposition, expiresAtMs])`, so changing any of them breaks the signature, and a `:` inside a value cannot move the boundary between two fields. `verifyGetSignature` rejects an expired or tampered URL. The dev route requires it for keys where `needsSignedGet` is true; profile photos stay readable without a signature.
- `readHead` opens the file and reads at most `maxBytes` from the start; it never loads the whole file.
- Each upload keeps a `.meta` file next to the object, so the `contentType` the client declared is the one served back. The type is not guessed from the file extension.
- Every key goes through `assertSafeKey` (no `..`, no leading or trailing `/`, no empty segment `//`, so two keys never name the same file), and the resolved path must stay inside `baseDir`. Otherwise the call throws `Path traversal attempt`.
- The clock comes from the `Clock` port.

## R2 placeholder

- Meant for staging and production. Every method throws `R2ObjectStore is not implemented yet`, and so does the constructor.
- Because the constructor throws, `OBJECT_STORE=r2` fails at boot. This is deliberate: the app must not start with a store that cannot save files.

## Testing

`test/object-store-contract.ts` checks: presigned PUT returns a URL and content-type headers, presigned GET returns a URL that expires after `ttlSeconds`, `head` and `readHead` return `null` for a missing object, `readHead` stops at `maxBytes`, `delete` of a missing object succeeds, a head and delete round trip, and traversal keys are rejected. The boot rules and the disk GET signature (expiry, tampered fields, other secret) are in `test/adapters.test.ts` (`objectStore`).
