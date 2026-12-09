# Token signer adapters

Purpose: sign and verify the `AccessToken` JWT with EdDSA (Ed25519), and publish the public keys for verifiers.

## Files

| File | Provides | Port |
| --- | --- | --- |
| `eddsa.ts` | `ACCESS_TOKEN_ISSUER`, `PrivateEd25519Jwk`, `EddsaTokenSigner`, `accessTokenSignerFromEnv(env, clock)`. | `TokenSigner` (`@xom/core/ports/token-signer`) |
| `jwks.ts` | `JwksTokenVerifier`: checks an AccessToken with the public keys at the api's JWKS address, cached 1 hour; an unknown `kid` fetches the set again, at most once every `JWKS_COOLDOWN_MS` (30 seconds, set explicitly; jose measures it on the real clock, not the injected one) (spec/05 §2). It cannot sign. |

## Rules

- `ACCESS_TOKEN_ISSUER` is `https://api.xom.app`, the `iss` of every JWT the API signs (`spec/05 §2`).
- The signer uses `EdDSA` with Ed25519. Each token carries a `kid`, plus `iss`, `aud`, `iat` and `exp`.
- `publicKeys()` returns the public JWKs without private material (the JWKS).
- `accessTokenSignerFromEnv` reads `ACCESS_TOKEN_KEYS` (a JSON array of private JWKs) and `ACCESS_TOKEN_CURRENT_KID`. Each entry is checked: it must be an Ed25519 private JWK (`kty` OKP, `crv` Ed25519, `d`, `x`) with a non-empty `kid`. The error message never prints the key.
- In `dev` and `test`, if `ACCESS_TOKEN_KEYS` is unset the signer creates an ephemeral key with a random `kid`. In `production` the variable is required, and the error points to `bun run keys:access-token`.
- Rotation: several keys can be published. The current `kid` signs, and all keys verify.

## Rotation procedure

See `scripts/README.md`. Remove an old key only after every token it signed has expired (AccessToken lifetime 15 minutes) and verifiers' JWKS caches have refreshed (1 hour).

## Failure modes

- Invalid `ACCESS_TOKEN_KEYS` throws at boot. Tampered, wrong-audience, expired or unsigned tokens fail verification.

## Testing

`test/token-signer-contract.ts` checks the round trip with claims and audience, rejection of a wrong audience or bad signature, expiry, and that `publicKeys()` has no private key material. `test/adapters.test.ts` covers the `alg: none` rejection, rotation across several keys, and the env rules.
