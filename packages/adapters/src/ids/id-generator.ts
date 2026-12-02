import type { IdGenerator } from "@xom/core/ports/id";
import { toBase64Url } from "#src/base64url.ts";

export const randomIds: IdGenerator = {
  uuid: () => Bun.randomUUIDv7(),
  token: (bytes = 32) => toBase64Url(crypto.getRandomValues(new Uint8Array(bytes))),
};
