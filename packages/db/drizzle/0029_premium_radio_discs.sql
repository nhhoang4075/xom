CREATE TABLE "radio_disc_unlocks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"disc_id" uuid NOT NULL,
	"ledger_entry_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "radio_disc_unlocks_space_disc_key" UNIQUE("space_id","disc_id"),
	CONSTRAINT "radio_disc_unlocks_ledger_entry_key" UNIQUE("ledger_entry_id")
);
--> statement-breakpoint
CREATE TABLE "radio_discs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"title" text NOT NULL,
	"artist" text NOT NULL,
	"price" integer NOT NULL,
	"preview_duration_ms" integer NOT NULL,
	"rights_reference" text NOT NULL,
	"on_sale" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "radio_discs_price" CHECK ("radio_discs"."price" BETWEEN 1 AND 500),
	CONSTRAINT "radio_discs_preview_duration" CHECK ("radio_discs"."preview_duration_ms" BETWEEN 1 AND 20000),
	CONSTRAINT "radio_discs_rights_reference" CHECK (length(btrim("radio_discs"."rights_reference")) > 0)
);
--> statement-breakpoint
ALTER TABLE "radio_disc_unlocks" ADD CONSTRAINT "radio_disc_unlocks_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "radio_disc_unlocks" ADD CONSTRAINT "radio_disc_unlocks_disc_id_radio_discs_id_fk" FOREIGN KEY ("disc_id") REFERENCES "public"."radio_discs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "radio_disc_unlocks" ADD CONSTRAINT "radio_disc_unlocks_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;