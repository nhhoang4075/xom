ALTER TABLE "radio_tracks" DROP CONSTRAINT "radio_tracks_position";--> statement-breakpoint
ALTER TABLE "radio_tracks" ALTER COLUMN "object_key" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "radio_tracks" ALTER COLUMN "mime_type" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "radio_tracks" ALTER COLUMN "size_bytes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "radio_discs" ADD COLUMN "duration_ms" integer;--> statement-breakpoint
ALTER TABLE "radio_tracks" ADD COLUMN "disc_id" uuid;--> statement-breakpoint
ALTER TABLE "radio_tracks" ADD CONSTRAINT "radio_tracks_owned_disc" FOREIGN KEY ("space_id","disc_id") REFERENCES "public"."radio_disc_unlocks"("space_id","disc_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "radio_tracks_active_disc" ON "radio_tracks" USING btree ("space_id","disc_id") WHERE "radio_tracks"."disc_id" IS NOT NULL AND "radio_tracks"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "radio_discs" ADD CONSTRAINT "radio_discs_duration" CHECK ("radio_discs"."duration_ms" IS NULL OR "radio_discs"."duration_ms" BETWEEN 10000 AND 900000);--> statement-breakpoint
ALTER TABLE "radio_tracks" ADD CONSTRAINT "radio_tracks_source" CHECK (("radio_tracks"."disc_id" IS NULL AND "radio_tracks"."object_key" IS NOT NULL AND "radio_tracks"."mime_type" IS NOT NULL AND "radio_tracks"."size_bytes" IS NOT NULL) OR ("radio_tracks"."disc_id" IS NOT NULL AND "radio_tracks"."object_key" IS NULL AND "radio_tracks"."mime_type" IS NULL AND "radio_tracks"."size_bytes" IS NULL AND "radio_tracks"."uploaded_by" IS NULL AND "radio_tracks"."duration_ms" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "radio_tracks" ADD CONSTRAINT "radio_tracks_position" CHECK ("radio_tracks"."position" IS NULL OR "radio_tracks"."position" >= 1);