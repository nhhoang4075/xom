ALTER TABLE "users" DROP CONSTRAINT "users_email_present";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "guest_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_guest_email_absent" CHECK ("users"."guest_expires_at" IS NULL OR "users"."email" IS NULL);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_email_present" CHECK ("users"."deleted_at" IS NOT NULL OR "users"."guest_expires_at" IS NOT NULL OR "users"."email" IS NOT NULL);