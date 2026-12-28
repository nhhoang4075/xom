ALTER TABLE "thanks" ADD COLUMN "zone_id" uuid;--> statement-breakpoint
ALTER TABLE "thanks" ADD COLUMN "bus_pending" boolean DEFAULT false NOT NULL;