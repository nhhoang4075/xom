import type { Look } from "@xom/protocol";
import { createLookComposer, type LookComposer } from "@xom/world-view/look";
import { ASSETS_URL } from "#src/lib/world/assets-url.ts";

let composer: LookComposer | undefined;

export function composeLook(look: Look): ReturnType<LookComposer> {
  composer ??= createLookComposer(ASSETS_URL);
  return composer(look);
}
