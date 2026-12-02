import { RequestMethod, VERSION_NEUTRAL } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA, VERSION_METADATA } from "@nestjs/common/constants";
import { DEFAULT_API_VERSION, type Endpoint, endpointPath, endpoints } from "@xom/protocol";

export type NestRoute = {
  controller: abstract new (...args: never[]) => unknown;
  name: string;
  handler: (...args: never[]) => unknown;
  key: string;
};

const join = (...parts: string[]) =>
  `/${parts
    .flatMap((p) => p.split("/"))
    .filter(Boolean)
    .join("/")}`;

export function routeKey(controller: object, handler: object): string | undefined {
  const path = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
  if (path === undefined) return undefined;
  const base = (Reflect.getMetadata(PATH_METADATA, controller) as string | undefined) ?? "";
  const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
  const version =
    Reflect.getMetadata(VERSION_METADATA, handler) ??
    Reflect.getMetadata(VERSION_METADATA, controller) ??
    String(DEFAULT_API_VERSION);
  const prefix = version === VERSION_NEUTRAL ? "" : `v${version}`;
  return `${method} ${join(prefix, base, path)}`;
}

export function nestRoutes(controllers: readonly NestRoute["controller"][]): NestRoute[] {
  const out: NestRoute[] = [];
  for (const controller of controllers) {
    for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      if (name === "constructor") continue;
      const handler = (controller.prototype as Record<string, NestRoute["handler"]>)[name];
      if (typeof handler !== "function") continue;
      const key = routeKey(controller, handler);
      if (key !== undefined) out.push({ controller, name, handler, key });
    }
  }
  return out;
}

export const endpointKey = (e: Endpoint) => `${e.method} ${endpointPath(e)}`;

let byKey: Map<string, Endpoint> | undefined;

export function endpointOfRoute(controller: object, handler: object): Endpoint | undefined {
  byKey ??= new Map(endpoints.map((e) => [endpointKey(e), e]));
  const key = routeKey(controller, handler);
  return key === undefined ? undefined : byKey.get(key);
}
