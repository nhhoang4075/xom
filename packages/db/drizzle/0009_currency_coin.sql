-- Currency is named `coin` in code (spec/_decisions.md "Tên đơn vị tiền trong code: `coin`"); the UI still says "Xu".
-- Hand-written: drizzle-kit would drop and recreate the enum, which cannot cast the old 'xu' rows.
ALTER TYPE "public"."currency" RENAME VALUE 'xu' TO 'coin';--> statement-breakpoint
ALTER TABLE "quests" RENAME COLUMN "reward_xu" TO "reward_coins";--> statement-breakpoint
-- CHECK constraints follow a column rename automatically; re-create to keep the stored expression readable.
ALTER TABLE "quests" DROP CONSTRAINT "quests_reward_nonneg";--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_reward_nonneg" CHECK ("quests"."reward_coins" >= 0);--> statement-breakpoint
UPDATE "quests" SET "goal" = ("goal" - 'xu') || jsonb_build_object('coins', "goal"->'xu') WHERE "goal" ? 'xu';--> statement-breakpoint
UPDATE "quest_progress" SET "metric" = 'coins' WHERE "metric" = 'xu';
