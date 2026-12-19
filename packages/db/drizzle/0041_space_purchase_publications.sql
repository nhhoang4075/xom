CREATE TABLE "item_purchase_publications" (
	"ledger_entry_id" uuid PRIMARY KEY NOT NULL,
	"buyer_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "item_purchase_publications" ADD CONSTRAINT "item_purchase_publications_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE cascade ON UPDATE no action;