/** Picks the render data of a space template. */
import { templateMap } from "@xom/core/sim";
import { flatRenderMap } from "#src/maps/flat-render-map.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import teamOffice from "#src/maps/team-office.render.json" with { type: "json" };

/** `team_office` has drawn render data; other templates draw flat tiles from their sim data (TODO(spec/12): per-template maps). */
export function renderMapFor(templateKey: string): RenderMap {
  return templateKey === "team_office"
    ? (teamOffice as unknown as RenderMap)
    : flatRenderMap(templateMap(templateKey));
}
