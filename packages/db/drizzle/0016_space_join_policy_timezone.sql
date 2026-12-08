CREATE TYPE "public"."join_policy" AS ENUM('open', 'approval');--> statement-breakpoint
ALTER TABLE "spaces" ADD COLUMN "join_policy" "join_policy" DEFAULT 'open' NOT NULL;--> statement-breakpoint
ALTER TABLE "spaces" ADD COLUMN "timezone" text;--> statement-breakpoint
ALTER TABLE "spaces" ADD COLUMN "timezone_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "spaces" ADD COLUMN "pending_timezone" text;--> statement-breakpoint
ALTER TABLE "spaces" ADD COLUMN "timezone_effective_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "spaces" ADD CONSTRAINT "spaces_pending_timezone_pair" CHECK (("spaces"."pending_timezone" IS NULL) = ("spaces"."timezone_effective_at" IS NULL));