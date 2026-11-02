-- Avatar layers become body / hair / outfit / accessory (spec/_decisions.md, 03/11/2026).
-- Postgres cannot remove enum values, so look_layer is recreated. Hand-edited from the drizzle output: wearable rows
-- (old layers top/bottom/shoes/skin/eyes) are deleted first and re-seeded from packages/core, and users.look is reset
-- because the old flat shape does not parse as the new Look (the app falls back to the default look and onboarding).
DELETE FROM "user_items" WHERE "item_key" IN (SELECT "item_key" FROM "items" WHERE "kind" = 'wearable');--> statement-breakpoint
DELETE FROM "items" WHERE "kind" = 'wearable';--> statement-breakpoint
UPDATE "users" SET "look" = '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "layer" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."look_layer";--> statement-breakpoint
CREATE TYPE "public"."look_layer" AS ENUM('body', 'hair', 'outfit', 'accessory');--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "layer" SET DATA TYPE "public"."look_layer" USING "layer"::"public"."look_layer";
