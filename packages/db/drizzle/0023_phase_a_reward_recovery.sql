CREATE TABLE "collab_reward_updates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"collab_doc_name" text NOT NULL,
	"space_id" uuid NOT NULL,
	"zone_id" uuid,
	"user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"bus_event_id" uuid NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "gathering_checks" (
	"zone_visit_id" uuid PRIMARY KEY NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reward_examinations" (
	"idempotency_key" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "zone_visits" ADD COLUMN "left_bus_pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "collab_reward_updates" ADD CONSTRAINT "collab_reward_updates_collab_doc_name_collab_docs_name_fk" FOREIGN KEY ("collab_doc_name") REFERENCES "public"."collab_docs"("name") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collab_reward_updates" ADD CONSTRAINT "collab_reward_updates_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collab_reward_updates" ADD CONSTRAINT "collab_reward_updates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collab_reward_updates" ADD CONSTRAINT "collab_reward_updates_zone_same_space_fk" FOREIGN KEY ("zone_id","space_id") REFERENCES "public"."zones"("id","space_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gathering_checks" ADD CONSTRAINT "gathering_checks_zone_visit_id_zone_visits_id_fk" FOREIGN KEY ("zone_visit_id") REFERENCES "public"."zone_visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collab_reward_updates_window_idx" ON "collab_reward_updates" USING btree ("space_id","zone_id","updated_at","user_id");--> statement-breakpoint
CREATE INDEX "collab_reward_updates_bus_event_idx" ON "collab_reward_updates" USING btree ("bus_event_id");--> statement-breakpoint
CREATE INDEX "collab_reward_updates_pending_idx" ON "collab_reward_updates" USING btree ("bus_event_id") WHERE "collab_reward_updates"."published_at" IS NULL;--> statement-breakpoint
CREATE INDEX "collab_reward_updates_published_idx" ON "collab_reward_updates" USING btree ("published_at") WHERE "collab_reward_updates"."published_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "gathering_checks_pending_idx" ON "gathering_checks" USING btree ("due_at") WHERE "gathering_checks"."completed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "gathering_checks_completed_idx" ON "gathering_checks" USING btree ("completed_at") WHERE "gathering_checks"."completed_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "reward_examinations_created_idx" ON "reward_examinations" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "zone_visits_left_bus_pending_idx" ON "zone_visits" USING btree ("left_at","id") WHERE "zone_visits"."left_bus_pending";--> statement-breakpoint
ALTER TABLE "zone_visits" ADD CONSTRAINT "zone_visits_left_bus_pending_closed" CHECK (NOT "zone_visits"."left_bus_pending" OR "zone_visits"."left_at" IS NOT NULL);