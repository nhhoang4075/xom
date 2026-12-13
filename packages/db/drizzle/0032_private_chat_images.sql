CREATE TABLE "chat_images" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"uploader_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"space_id" uuid,
	"zone_id" uuid,
	"peer_id" uuid,
	"object_key" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_images_destination" CHECK (
    ("chat_images"."channel" = 'zone' AND "chat_images"."space_id" IS NOT NULL AND "chat_images"."zone_id" IS NOT NULL AND "chat_images"."peer_id" IS NULL)
    OR ("chat_images"."channel" = 'dm' AND "chat_images"."space_id" IS NULL AND "chat_images"."zone_id" IS NULL AND "chat_images"."peer_id" IS NOT NULL
      AND "chat_images"."peer_id" <> "chat_images"."uploader_id")),
	CONSTRAINT "chat_images_type" CHECK ("chat_images"."content_type" IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
	CONSTRAINT "chat_images_size" CHECK ("chat_images"."size_bytes" BETWEEN 1 AND 26214400)
);
--> statement-breakpoint
CREATE TABLE "chat_message_images" (
	"chat_message_id" uuid PRIMARY KEY NOT NULL,
	"chat_image_id" uuid NOT NULL,
	"recipient_ids" uuid[] NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_message_images_audience" CHECK (cardinality("chat_message_images"."recipient_ids") > 0)
);
--> statement-breakpoint
ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_messages_body";--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "chat_image_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_message_images" ADD CONSTRAINT "chat_message_images_chat_image_id_chat_images_id_fk" FOREIGN KEY ("chat_image_id") REFERENCES "public"."chat_images"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_images_object_key" ON "chat_images" USING btree ("object_key");--> statement-breakpoint
CREATE INDEX "chat_images_created_idx" ON "chat_images" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "chat_message_images_image_key" ON "chat_message_images" USING btree ("chat_image_id");--> statement-breakpoint
CREATE INDEX "chat_message_images_sent_idx" ON "chat_message_images" USING btree ("sent_at");--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_private_image_scope" CHECK ("chat_messages"."chat_image_id" IS NULL OR ("chat_messages"."channel" IN ('zone','dm') AND "chat_messages"."file_id" IS NULL));--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_body" CHECK (char_length("chat_messages"."body") <= 2000 AND (char_length("chat_messages"."body") > 0 OR "chat_messages"."file_id" IS NOT NULL OR "chat_messages"."chat_image_id" IS NOT NULL));