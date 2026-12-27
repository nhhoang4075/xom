ALTER TABLE "votes" ADD COLUMN "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "votes" ADD COLUMN "eligible_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;