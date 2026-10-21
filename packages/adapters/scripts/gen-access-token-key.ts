// `bun run keys:access-token [kid]`: prints a new Ed25519 private key (JWK with kid) for ACCESS_TOKEN_KEYS.
// First key:   ACCESS_TOKEN_KEYS='[<printed key>]'  ACCESS_TOKEN_CURRENT_KID=<kid>
// Rotation:    append the new key to the array, set ACCESS_TOKEN_CURRENT_KID to it, and drop the old key once
//              every AccessToken signed with it has expired (15 minutes) and JWKS caches have refreshed (1 hour).
import { generateAccessTokenKey } from "#src/token-signer/eddsa.ts";

const kid =
  process.argv[2] ?? `k-${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`;
const key = await generateAccessTokenKey(kid);
console.log(JSON.stringify(key));
console.error(`kid: ${kid}  (keep this secret: it contains the private part "d")`);
