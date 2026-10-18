ALTER TABLE "space_items" ALTER COLUMN "tx" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "space_items" ALTER COLUMN "ty" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "space_items" ADD COLUMN "stored_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "space_items" ADD CONSTRAINT "space_items_stored" CHECK (("space_items"."stored_at" IS NULL) = ("space_items"."tx" IS NOT NULL AND "space_items"."ty" IS NOT NULL)
       AND ("space_items"."stored_at" IS NULL OR (NOT "space_items"."builtin" AND "space_items"."zone_id" IS NULL)));