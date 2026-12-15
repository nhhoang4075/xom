CREATE TABLE "npc_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"npc_key" text NOT NULL,
	"space_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "npc_events_object" CHECK (jsonb_typeof("npc_events"."data") = 'object')
);
--> statement-breakpoint
ALTER TABLE "npc_events" ADD CONSTRAINT "npc_events_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "npc_events" ADD CONSTRAINT "npc_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "npc_events_space_member_idx" ON "npc_events" USING btree ("space_id","npc_key","user_id","expires_at");--> statement-breakpoint
CREATE INDEX "npc_events_expiry_idx" ON "npc_events" USING btree ("expires_at");