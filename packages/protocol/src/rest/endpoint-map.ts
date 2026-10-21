import type { activityEndpoints } from "./activity.ts";
import { endpoints } from "./define.ts";
import type { socialEndpoints } from "./social.ts";
import type { spacesEndpoints } from "./spaces.ts";
import type { usersEndpoints } from "./users.ts";

// Type-only imports: they do not change module evaluation order, which decides the endpoint order in openapi.yaml.
type AnyEndpoint =
  | (typeof activityEndpoints)[number]
  | (typeof socialEndpoints)[number]
  | (typeof spacesEndpoints)[number]
  | (typeof usersEndpoints)[number];

/** Bảng kiểu `operationId` → khai báo endpoint (giữ kiểu của từng schema), dùng để suy ra kiểu request/response theo `operationId`. */
export type EndpointMap = { [E in AnyEndpoint as E["operationId"]]: E };

/** Mọi `operationId` đã khai báo, dạng union literal: gõ sai thì lỗi lúc biên dịch. */
export type OperationId = keyof EndpointMap;

/** Lấy khai báo endpoint theo `operationId`, kiểu chính xác của endpoint đó. Ném lỗi nếu chưa khai báo (chỉ xảy ra khi ép kiểu). */
export function endpointById<Op extends OperationId>(operationId: Op): EndpointMap[Op] {
  const e = endpoints.find((x) => x.operationId === operationId);
  if (!e) throw new Error(`Unknown operationId ${operationId}: define it in packages/protocol first`);
  return e as EndpointMap[Op];
}
