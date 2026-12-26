ALTER TABLE "meetups" ADD COLUMN "series_starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meetups" ADD COLUMN "exceptions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "meetups" ADD CONSTRAINT "meetups_series_start" CHECK ("meetups"."series_starts_at" IS NULL OR "meetups"."series_starts_at" <= "meetups"."starts_at");--> statement-breakpoint
ALTER TABLE "meetups" ADD CONSTRAINT "meetups_exceptions_array" CHECK (jsonb_typeof("meetups"."exceptions") = 'array');--> statement-breakpoint
ALTER TABLE "meetups" ADD CONSTRAINT "meetups_exceptions_need_rrule" CHECK ("meetups"."rrule" IS NOT NULL OR "meetups"."exceptions" = '[]'::jsonb);