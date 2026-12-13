CREATE TYPE "public"."recording_end_reason" AS ENUM('stopped', 'declined', 'expired', 'emptied', 'time_limit', 'failed');--> statement-breakpoint
CREATE TYPE "public"."recording_status" AS ENUM('pending', 'recording', 'processing', 'ready', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "recordings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"zone_id" uuid NOT NULL,
	"space_item_id" uuid NOT NULL,
	"started_by" uuid,
	"status" "recording_status" DEFAULT 'pending' NOT NULL,
	"egress_id" text,
	"object_key" text NOT NULL,
	"size_bytes" bigint,
	"duration_ms" integer,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"end_reason" "recording_end_reason",
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recordings_size_nonnegative" CHECK ("recordings"."size_bytes" IS NULL OR "recordings"."size_bytes" >= 0),
	CONSTRAINT "recordings_duration_range" CHECK ("recordings"."duration_ms" IS NULL OR "recordings"."duration_ms" BETWEEN 0 AND 7200000),
	CONSTRAINT "recordings_started_when_running" CHECK ("recordings"."status" IN ('pending', 'cancelled', 'failed') OR "recordings"."started_at" IS NOT NULL),
	CONSTRAINT "recordings_ready_complete" CHECK ("recordings"."status" <> 'ready' OR ("recordings"."ended_at" IS NOT NULL AND "recordings"."size_bytes" IS NOT NULL AND "recordings"."duration_ms" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "space_items" ADD CONSTRAINT "space_items_id_space_key" UNIQUE("id","space_id");--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_space_item_same_space_fk" FOREIGN KEY ("space_item_id","space_id") REFERENCES "public"."space_items"("id","space_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_zone_same_space_fk" FOREIGN KEY ("zone_id","space_id") REFERENCES "public"."zones"("id","space_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "recordings_object_key" ON "recordings" USING btree ("object_key");--> statement-breakpoint
CREATE UNIQUE INDEX "recordings_egress_id" ON "recordings" USING btree ("egress_id") WHERE "recordings"."egress_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "recordings_one_live_per_item" ON "recordings" USING btree ("space_item_id") WHERE "recordings"."status" IN ('pending', 'recording');--> statement-breakpoint
CREATE INDEX "recordings_space_ready_idx" ON "recordings" USING btree ("space_id","ended_at" DESC NULLS LAST) WHERE "recordings"."status" = 'ready' AND "recordings"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "recordings_ended_idx" ON "recordings" USING btree ("ended_at") WHERE "recordings"."ended_at" IS NOT NULL;
