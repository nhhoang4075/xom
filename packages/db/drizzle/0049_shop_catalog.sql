INSERT INTO "items" ("item_key", "kind", "function", "name", "price", "footprint_w", "footprint_h", "utility", "scenery", "min_space_level", "max_level", "data", "retired_at")
VALUES
  ('whiteboard', 'furniture', 'whiteboard', 'Bảng trắng', 100, 2, 1, 3, 0, 1, 1, '{"placement":"wall","walkable":false,"builtin":true,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, now()),
  ('note_board', 'furniture', 'note_board', 'Bảng ghi chú', 60, 2, 1, 2, 0, 1, 1, '{"placement":"wall","walkable":false,"builtin":true,"removable":true,"zoneOnly":false,"limit":{"perZone":2},"priority":"P0"}'::jsonb, now()),
  ('fame_board', 'furniture', 'fame_board', 'Bảng danh vọng', 250, 2, 1, 3, 2, 1, 1, '{"placement":"wall","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{"perSpace":1},"priority":"P1"}'::jsonb, now()),
  ('projector', 'furniture', 'projector', 'Máy chiếu', 300, 3, 1, 6, 0, 1, 1, '{"placement":"wall","walkable":false,"builtin":false,"removable":true,"zoneOnly":true,"limit":{"perZone":1},"priority":"P1"}'::jsonb, now()),
  ('potted_plant', 'furniture', NULL, 'Cây nhỏ', 30, 1, 1, 0, 2, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('big_plant', 'furniture', NULL, 'Cây lớn', 60, 2, 1, 0, 4, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('mascot_cat', 'furniture', 'mascot', 'Mèo', 400, 1, 1, 0, 6, 1, 1, '{"placement":"floor","walkable":true,"builtin":false,"removable":true,"zoneOnly":false,"limit":{"perSpace":1},"priority":"P2"}'::jsonb, NULL),
  ('recorder', 'furniture', 'recorder', 'Máy quay', 750, 1, 1, 6, 0, 1, 1, '{"hourlyPrice":50,"placement":"floor","walkable":false,"builtin":true,"removable":false,"zoneOnly":true,"rooms":["meeting"],"limit":{"perZone":1},"priority":"P2"}'::jsonb, NULL),
  ('radio', 'furniture', 'radio', 'Radio lofi', NULL, 1, 1, 4, 1, 1, 1, '{"placement":"floor","walkable":false,"builtin":true,"removable":true,"zoneOnly":false,"limit":{"perZone":1},"priority":"P1"}'::jsonb, NULL),
  ('rug', 'furniture', NULL, 'Thảm', 40, 2, 2, 0, 2, 1, 1, '{"placement":"floor","walkable":true,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, now()),
  ('bench', 'furniture', NULL, 'Ghế dài', 50, 2, 1, 0, 2, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, now()),
  ('sofa', 'furniture', NULL, 'Sofa', 80, 2, 1, 0, 4, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, now()),
  ('balloon_yellow', 'furniture', NULL, 'Bóng bay vàng', 20, 1, 1, 0, 1, 1, 1, '{"placement":"floor","walkable":true,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('balloon_blue', 'furniture', NULL, 'Bóng bay lam', 20, 1, 1, 0, 1, 1, 1, '{"placement":"floor","walkable":true,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('balloon_red', 'furniture', NULL, 'Bóng bay đỏ', 20, 1, 1, 0, 1, 1, 1, '{"placement":"floor","walkable":true,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('balloon_green', 'furniture', NULL, 'Bóng bay lục', 20, 1, 1, 0, 1, 1, 1, '{"placement":"floor","walkable":true,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('easel', 'furniture', NULL, 'Giá tranh', 100, 1, 1, 0, 3, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('christmas_tree', 'furniture', NULL, 'Thông Giáng sinh', 150, 2, 1, 0, 5, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('snack_fridge', 'furniture', NULL, 'Đồ ăn vặt', 200, 2, 1, 0, 3, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('piano', 'furniture', NULL, 'Piano', 400, 2, 1, 0, 6, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL),
  ('gold_statue', 'furniture', NULL, 'Tượng vàng', 500, 1, 1, 0, 8, 1, 1, '{"placement":"floor","walkable":false,"builtin":false,"removable":true,"zoneOnly":false,"limit":{},"priority":"P0"}'::jsonb, NULL)
ON CONFLICT ("item_key") DO UPDATE SET
  "kind" = excluded."kind", "function" = excluded."function", "name" = excluded."name", "price" = excluded."price",
  "footprint_w" = excluded."footprint_w", "footprint_h" = excluded."footprint_h",
  "utility" = excluded."utility", "scenery" = excluded."scenery",
  "min_space_level" = excluded."min_space_level", "max_level" = excluded."max_level",
  "data" = excluded."data", "retired_at" = excluded."retired_at", "updated_at" = now();
