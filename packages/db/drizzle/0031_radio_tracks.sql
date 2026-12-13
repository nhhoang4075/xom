CREATE TABLE "radio_tracks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"title" text NOT NULL,
	"object_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"duration_ms" integer,
	"position" integer,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "radio_tracks_title_length" CHECK (char_length(btrim("radio_tracks"."title")) BETWEEN 1 AND 80),
	CONSTRAINT "radio_tracks_mime" CHECK ("radio_tracks"."mime_type" IN ('audio/mpeg', 'audio/mp4')),
	CONSTRAINT "radio_tracks_size" CHECK ("radio_tracks"."size_bytes" BETWEEN 1 AND 15728640),
	CONSTRAINT "radio_tracks_duration" CHECK ("radio_tracks"."duration_ms" IS NULL OR "radio_tracks"."duration_ms" BETWEEN 10000 AND 900000),
	CONSTRAINT "radio_tracks_position" CHECK ("radio_tracks"."position" IS NULL OR "radio_tracks"."position" BETWEEN 1 AND 20),
	CONSTRAINT "radio_tracks_playlist_member" CHECK (("radio_tracks"."position" IS NOT NULL) = ("radio_tracks"."duration_ms" IS NOT NULL AND "radio_tracks"."deleted_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "radio_tracks" ADD CONSTRAINT "radio_tracks_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "radio_tracks" ADD CONSTRAINT "radio_tracks_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "radio_tracks_object_key" ON "radio_tracks" USING btree ("object_key");--> statement-breakpoint
CREATE INDEX "radio_tracks_pending_idx" ON "radio_tracks" USING btree ("space_id","created_at") WHERE "radio_tracks"."duration_ms" IS NULL AND "radio_tracks"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "radio_tracks_deleted_idx" ON "radio_tracks" USING btree ("deleted_at") WHERE "radio_tracks"."deleted_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "radio_tracks" ADD CONSTRAINT "radio_tracks_space_position" UNIQUE ("space_id","position") DEFERRABLE INITIALLY DEFERRED;
