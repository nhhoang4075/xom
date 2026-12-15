CREATE TABLE "npc_memories" (
	"space_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"npc_key" text NOT NULL,
	"kind" text NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "npc_memories_space_id_user_id_npc_key_kind_pk" PRIMARY KEY("space_id","user_id","npc_key","kind"),
	CONSTRAINT "npc_memories_version" CHECK ("npc_memories"."version" > 0),
	CONSTRAINT "npc_memories_object" CHECK (jsonb_typeof("npc_memories"."data") = 'object')
);
--> statement-breakpoint
CREATE TABLE "npc_turns" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"npc_key" text NOT NULL,
	"space_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"answer_id" uuid DEFAULT uuidv7() NOT NULL,
	"input" text,
	"answer" text,
	"omit_from_model" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "npc_turns_pair" CHECK (("npc_turns"."input" IS NULL) = ("npc_turns"."answer" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "npc_memories" ADD CONSTRAINT "npc_memories_space_id_user_id_space_members_space_id_user_id_fk" FOREIGN KEY ("space_id","user_id") REFERENCES "public"."space_members"("space_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "npc_turns" ADD CONSTRAINT "npc_turns_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "npc_turns" ADD CONSTRAINT "npc_turns_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "npc_turns_space_member_idx" ON "npc_turns" USING btree ("space_id","npc_key","user_id","expires_at");--> statement-breakpoint
CREATE INDEX "npc_turns_expiry_idx" ON "npc_turns" USING btree ("expires_at");