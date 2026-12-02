-- Backfill `zones` rows for team_office spaces created before the real map (PR #141).
-- Values mirror the zones in packages/core/src/sim/maps/team-office.data.ts (what createSpace inserts).
-- Existing rows (including orphans such as `library`) are never touched; idempotent via the
-- unique key (space_id, zone_key).
INSERT INTO "zones" ("space_id", "zone_key", "name", "privacy", "mode")
SELECT s."id", z."zone_key", z."name", z."privacy"::"zone_privacy", z."mode"::"zone_mode"
FROM "spaces" s
CROSS JOIN (VALUES
  ('meeting-a', 'Phòng họp A', 'open', 'talk'),
  ('meeting-b', 'Phòng họp B', 'open', 'talk'),
  ('focus', 'Góc yên lặng', 'open', 'quiet'),
  ('pantry', 'Góc cà phê', 'open', 'talk'),
  ('garden', 'Vườn thư giãn', 'open', 'talk'),
  ('event-hall', 'Phòng sự kiện', 'open', 'stage')
) AS z("zone_key", "name", "privacy", "mode")
WHERE s."template_key" = 'team_office'
ON CONFLICT ("space_id", "zone_key") DO NOTHING;
