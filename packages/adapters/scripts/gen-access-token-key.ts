import { generateAccessTokenKey } from "#src/token-signer/eddsa.ts";

const kid =
  process.argv[2] ?? `k-${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 8)}`;
const key = await generateAccessTokenKey(kid);
console.log(JSON.stringify(key));
console.error(`kid: ${kid}  (keep this secret: it contains the private part "d")`);
