INSERT INTO "items" ("item_key", "kind", "function", "name", "price", "footprint_w", "footprint_h", "utility", "scenery", "min_space_level", "max_level", "data")
VALUES ('radio', 'furniture', 'radio', 'Radio lofi', 120, 1, 1, 4, 1, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{"perZone":1},"priority":"P1"}'::jsonb)
ON CONFLICT ("item_key") DO NOTHING;--> statement-breakpoint
INSERT INTO "space_items" ("space_id", "item_key", "zone_id", "tx", "ty", "builtin", "template_object_key")
SELECT s."id", 'radio', z."id", 11, 28, true, 'pantry-radio'
FROM "spaces" s
JOIN "zones" z ON z."space_id" = s."id" AND z."zone_key" = 'pantry'
WHERE s."template_key" = 'team_office'
ON CONFLICT ("space_id", "template_object_key") DO NOTHING;
