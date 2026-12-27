# zone

Purpose: pure rules for the marks of a zone on the map. Nothing here imports Phaser or the DOM.

## Files

| File | What it does |
|---|---|
| `event-sign.ts` | The live event sign of a zone (F-CAL-05, `spec/12-world.md` §6): `eventSignContent` (near: "Đang có lịch: <title>", with " · <time>" when `eventTime` is set, which the host does for a private event the player may not view, mid: "Đang có lịch", far: the calendar icon), `eventSignPoint`, `signPointsOf` (where the sign of each zone goes), `fitText` (cuts a long name with "…") and `signText` (cuts the name only, never the time) |

## Non-obvious rules

- Near, the sign sits above the picture of the door that leads into the zone. A zone without a drawn door (`garden`, and every zone of a flat map) uses its label point.
- The label point is the centre of the top edge of the zone, the default of `label:<key>` in `spec/12-world.md` §4.4. No map has a `label:<key>` object yet. Mid and far always use it.
- The camera presets are 2 and 1, so only the near form is reachable today (`src/camera/README.md`). Mid and far follow the spec table for when a smaller zoom exists.

## Testing

`test/zone/event-sign.test.ts` covers the content and position per level, the door and label points of team_office, and the text cut.
