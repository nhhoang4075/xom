import { activityEndpoints } from "./activity.ts";
import { chatImageEndpoints } from "./chat-images.ts";
import { type Endpoint, validateEndpoints } from "./define.ts";
import { radioDiscEndpoints } from "./radio-discs.ts";
import { radioTrackEndpoints } from "./radio-tracks.ts";
import { socialEndpoints } from "./social.ts";
import { spacesEndpoints } from "./spaces.ts";
import { usersEndpoints } from "./users.ts";

const declarations = [
  ...usersEndpoints,
  ...activityEndpoints,
  ...chatImageEndpoints,
  ...radioDiscEndpoints,
  ...radioTrackEndpoints,
  ...socialEndpoints,
  ...spacesEndpoints,
];
validateEndpoints(declarations);
export const endpoints: Endpoint[] = declarations;

type AnyEndpoint = (typeof declarations)[number];

export type EndpointMap = { [E in AnyEndpoint as E["operationId"]]: E };

export type OperationId = keyof EndpointMap;

export function endpointById<Op extends OperationId>(operationId: Op): EndpointMap[Op] {
  const e = endpoints.find((x) => x.operationId === operationId);
  if (!e) throw new Error(`Unknown operationId ${operationId}: define it in packages/protocol first`);
  return e as EndpointMap[Op];
}
