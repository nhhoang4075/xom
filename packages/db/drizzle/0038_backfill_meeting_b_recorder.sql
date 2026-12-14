INSERT INTO "items" ("item_key", "kind", "function", "name", "price", "footprint_w", "footprint_h", "utility", "scenery", "min_space_level", "max_level", "data")
VALUES ('recorder', 'furniture', 'recorder', 'Máy quay', NULL, 1, 1, 6, 0, 1, 1, '{"hourlyPrice":50,"placement":"floor","walkable":false,"builtin":true,"removable":false,"zoneOnly":true,"limit":{"perSpace":1},"priority":"P2"}'::jsonb)
ON CONFLICT ("item_key") DO UPDATE SET
  "kind" = excluded."kind", "function" = excluded."function", "layer" = NULL,
  "name" = excluded."name", "price" = excluded."price",
  "footprint_w" = excluded."footprint_w", "footprint_h" = excluded."footprint_h",
  "utility" = excluded."utility", "scenery" = excluded."scenery",
  "min_space_level" = excluded."min_space_level", "max_level" = excluded."max_level",
  "data" = excluded."data", "retired_at" = NULL, "updated_at" = now();--> statement-breakpoint
INSERT INTO "space_items" ("space_id", "item_key", "zone_id", "tx", "ty", "dir", "builtin", "template_object_key")
SELECT s."id", 'recorder', z."id", 16, 5, 'down', true, 'meeting-b-recorder'
FROM "spaces" s
JOIN "zones" z ON z."space_id" = s."id" AND z."zone_key" = 'meeting-b'
WHERE s."template_key" = 'team_office' AND s."deleted_at" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "space_items" i WHERE i."space_id" = s."id" AND i."item_key" = 'recorder'
  )
ON CONFLICT ("space_id", "template_object_key") DO NOTHING;
