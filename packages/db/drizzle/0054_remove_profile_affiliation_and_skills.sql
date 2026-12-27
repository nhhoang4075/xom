ALTER TABLE "users" DROP CONSTRAINT "users_affiliation_len";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_skills_count";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "affiliation";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "skills";