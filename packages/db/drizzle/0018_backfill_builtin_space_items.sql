INSERT INTO "items" ("item_key", "kind", "function", "name", "price", "footprint_w", "footprint_h", "utility", "scenery", "min_space_level", "max_level", "data")
VALUES
  ('cabinet', 'furniture', 'cabinet', 'Tủ tài liệu', NULL, 2, 1, 3, 0, 1, 1, '{"placement":"floor","walkable":false,"builtin":true,"removable":false,"zoneOnly":false,"limit":{"perSpace":1},"priority":"P0"}'::jsonb),
  ('calendar', 'furniture', 'calendar', 'Tấm lịch', NULL, 1, 1, 2, 0, 1, 1, '{"placement":"wall","walkable":false,"builtin":true,"removable":false,"zoneOnly":false,"limit":{"perSpace":1},"priority":"P1"}'::jsonb),
  ('whiteboard', 'furniture', 'whiteboard', 'Bảng trắng', 100, 2, 1, 3, 0, 1, 1, '{"placement":"wall","walkable":false,"builtin":true,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb)
ON CONFLICT ("item_key") DO NOTHING;--> statement-breakpoint
INSERT INTO "space_items" ("space_id", "item_key", "zone_id", "tx", "ty", "dir", "builtin", "template_object_key")
SELECT s."id", b."item_key", z."id", b."tx", b."ty", b."dir"::"dir", true, b."template_object_key"
FROM "spaces" s
CROSS JOIN (VALUES
  ('lobby-cabinet', 'cabinet', 30, 1, 'down', NULL),
  ('lobby-calendar', 'calendar', 36, 1, 'down', NULL),
  ('meeting-a-whiteboard', 'whiteboard', 7, 3, 'down', 'meeting-a'),
  ('meeting-b-whiteboard', 'whiteboard', 19, 3, 'down', 'meeting-b')
) AS b("template_object_key", "item_key", "tx", "ty", "dir", "zone_key")
LEFT JOIN "zones" z ON z."space_id" = s."id" AND z."zone_key" = b."zone_key"
WHERE s."template_key" = 'team_office'
ON CONFLICT ("space_id", "template_object_key") DO NOTHING;
