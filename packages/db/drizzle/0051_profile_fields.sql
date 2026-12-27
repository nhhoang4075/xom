ALTER TABLE "users" ADD COLUMN "handle_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "affiliation" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "skills" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_affiliation_len" CHECK ("users"."affiliation" IS NULL OR char_length("users"."affiliation") BETWEEN 1 AND 80);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_skills_count" CHECK (cardinality("users"."skills") <= 8);