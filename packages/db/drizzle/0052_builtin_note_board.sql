INSERT INTO "space_items" ("space_id", "item_key", "zone_id", "tx", "ty", "dir", "builtin", "template_object_key")
SELECT s."id", 'note_board', z."id", COALESCE(free."tx", 22), 4, 'down', true, 'meeting-b-note-board'
FROM "spaces" s
JOIN "zones" z ON z."space_id" = s."id" AND z."zone_key" = 'meeting-b'
LEFT JOIN LATERAL (
  SELECT c."tx"
  FROM (VALUES (1, 22), (2, 17), (3, 15)) AS c("rank", "tx")
  WHERE NOT EXISTS (
    SELECT 1
    FROM "space_items" i
    JOIN "items" t ON t."item_key" = i."item_key"
    WHERE i."space_id" = s."id" AND i."stored_at" IS NULL
      AND i."tx" < c."tx" + 2 AND i."tx" + t."footprint_w" > c."tx"
      AND i."ty" >= 4 AND i."ty" - t."footprint_h" < 4
  )
  ORDER BY c."rank"
  LIMIT 1
) free ON true
WHERE s."template_key" = 'team_office' AND s."deleted_at" IS NULL
ON CONFLICT ("space_id", "template_object_key") DO NOTHING;
