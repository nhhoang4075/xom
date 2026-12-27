# zone

Purpose: pure rules for the marks of a zone on the map. Nothing here imports Phaser or the DOM.

## Files

| File | What it does |
|---|---|
| `event-sign.ts` | The live event sign of a zone (F-CAL-05, `spec/12-world.md` §6): `eventSignContent` (near: "Đang có lịch: <title>", with " · <time>" when `eventTime` is set, which the host does for a private event the player may not view, mid: "Đang có lịch", far: the calendar icon), `eventSignPoint`, `signPointsOf` (where the sign of each zone goes), `fitText` (cuts a long name with "…") and `signText` (cuts the name only, never the time) |
| `zone-lock-indicator.ts` | `lockIndicatorPoints`: for a locked zone, returns its door and label anchors at near zoom and its label anchor at mid and overview zoom; duplicate fallback points collapse to one icon |
| `publishing-count.ts` | `publishingCountInZone`: counts avatars publishing media in a zone for the overview meeting chip (`spec/12-world.md` §6) |

## Non-obvious rules

- Near, the sign sits above the picture of the door that leads into the zone. A zone without a drawn door (`garden`, and every zone of a flat map) uses its label point.
- The label point is the `label:<key>` anchor, the centre of the top edge of the zone by default (`spec/12-world.md` §4.4). Mid and far always use it for the event sign and ZoneLock indicator.
- A ZoneLock indicator uses the `lock` colour token and stays at a fixed screen size. It sits just below its anchor so a scheduled sign at the same anchor remains readable.
- The camera presets reach near at 2 and 1, mid at 0.5, and far at 0.25 (`src/camera/README.md`).

## Testing

`test/zone/event-sign.test.ts` covers event sign content and position. `test/zone/zone-lock-indicator.test.ts` covers the ZoneLock anchors by zoom, unlocked visibility and the fallback when the door and label points match.
