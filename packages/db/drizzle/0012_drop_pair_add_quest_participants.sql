-- Drop pair streaks and pair quests (spec/_decisions.md, 23/10/2026).
-- Postgres cannot remove enum values, so quest_kind / quest_scope are recreated. Hand-edited from the drizzle output:
-- pair rows are deleted first (quest_progress cascades from quests), and the index/check that mention the enums are
-- dropped before the type change and re-created after it.
DELETE FROM "streaks" WHERE "kind" = 'pair';--> statement-breakpoint
DELETE FROM "quests" WHERE "scope" = 'pair' OR "kind" = 'pair';--> statement-breakpoint
CREATE TABLE "quest_participants" (
	"quest_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"first_contributed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "quest_participants_quest_id_user_id_pk" PRIMARY KEY("quest_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "quests" DROP CONSTRAINT "quests_scope_shape";--> statement-breakpoint
ALTER TABLE "quests" DROP CONSTRAINT "quests_build_shape";--> statement-breakpoint
DROP INDEX "quests_build_area_key";--> statement-breakpoint
ALTER TABLE "streaks" DROP CONSTRAINT "streaks_shape";--> statement-breakpoint
ALTER TABLE "quests" DROP CONSTRAINT "quests_partner_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "streaks" DROP CONSTRAINT "streaks_partner_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "quests" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."quest_kind";--> statement-breakpoint
CREATE TYPE "public"."quest_kind" AS ENUM('weekly', 'build');--> statement-breakpoint
ALTER TABLE "quests" ALTER COLUMN "kind" SET DATA TYPE "public"."quest_kind" USING "kind"::"public"."quest_kind";--> statement-breakpoint
ALTER TABLE "quests" ALTER COLUMN "scope" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."quest_scope";--> statement-breakpoint
CREATE TYPE "public"."quest_scope" AS ENUM('user', 'space');--> statement-breakpoint
ALTER TABLE "quests" ALTER COLUMN "scope" SET DATA TYPE "public"."quest_scope" USING "scope"::"public"."quest_scope";--> statement-breakpoint
DROP INDEX "streaks_solo_key";--> statement-breakpoint
DROP INDEX "streaks_pair_key";--> statement-breakpoint
DROP INDEX "streaks_partner_idx";--> statement-breakpoint
ALTER TABLE "quest_participants" ADD CONSTRAINT "quest_participants_quest_id_quests_id_fk" FOREIGN KEY ("quest_id") REFERENCES "public"."quests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quest_participants" ADD CONSTRAINT "quest_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quest_participants_user_idx" ON "quest_participants" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "streaks_user_key" ON "streaks" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "quests" DROP COLUMN "partner_id";--> statement-breakpoint
ALTER TABLE "streaks" DROP COLUMN "kind";--> statement-breakpoint
ALTER TABLE "streaks" DROP COLUMN "partner_id";--> statement-breakpoint
DROP TYPE "public"."streak_kind";--> statement-breakpoint
CREATE UNIQUE INDEX "quests_build_area_key" ON "quests" USING btree ("space_id","area_key") WHERE "quests"."kind" = 'build';--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_scope_shape" CHECK (("quests"."scope" = 'user' AND "quests"."user_id" IS NOT NULL AND "quests"."space_id" IS NULL)
       OR ("quests"."scope" = 'space' AND "quests"."space_id" IS NOT NULL AND "quests"."user_id" IS NULL));--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_build_shape" CHECK (("quests"."kind" = 'build') = ("quests"."area_key" IS NOT NULL) AND ("quests"."kind" <> 'build' OR "quests"."scope" = 'space'));
