import type { activityEndpoints } from "./activity.ts";
import type { chatImageEndpoints } from "./chat-images.ts";
import { endpoints } from "./define.ts";
import type { radioDiscEndpoints } from "./radio-discs.ts";
import type { radioTrackEndpoints } from "./radio-tracks.ts";
import type { socialEndpoints } from "./social.ts";
import type { spacesEndpoints } from "./spaces.ts";
import type { usersEndpoints } from "./users.ts";

type AnyEndpoint =
  | (typeof activityEndpoints)[number]
  | (typeof chatImageEndpoints)[number]
  | (typeof radioDiscEndpoints)[number]
  | (typeof radioTrackEndpoints)[number]
  | (typeof socialEndpoints)[number]
  | (typeof spacesEndpoints)[number]
  | (typeof usersEndpoints)[number];

export type EndpointMap = { [E in AnyEndpoint as E["operationId"]]: E };

export type OperationId = keyof EndpointMap;

export function endpointById<Op extends OperationId>(operationId: Op): EndpointMap[Op] {
  const e = endpoints.find((x) => x.operationId === operationId);
  if (!e) throw new Error(`Unknown operationId ${operationId}: define it in packages/protocol first`);
  return e as EndpointMap[Op];
}
