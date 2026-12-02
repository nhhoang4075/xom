# ID adapters

Purpose: the production implementation of the `IdGenerator` port.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `id-generator.ts` | `randomIds`: `uuid()` returns a UUIDv7 from `Bun.randomUUIDv7()`. `token(bytes = 32)` returns the base64url form of `bytes` cryptographically random bytes. Formerly `system.ts`; renamed because that name did not say what the file does. | `IdGenerator` (`@xom/core/ports/id`) |

## Notes

- The default token is 32 bytes, which is 256 bits of randomness.
- Tokens are unpadded base64url, using `toBase64Url` from `src/base64url.ts`.

## Testing

`test/id-generator-contract.ts` checks that `uuid()` is a 36-character lowercase UUID with unique values, and that `token()` is unpadded base64url of the requested length.
