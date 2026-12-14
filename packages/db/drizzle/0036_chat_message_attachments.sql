CREATE TABLE "chat_message_files" (
	"chat_message_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"file_id" uuid NOT NULL,
	CONSTRAINT "chat_message_files_chat_message_id_position_pk" PRIMARY KEY("chat_message_id","position"),
	CONSTRAINT "chat_message_files_position" CHECK ("chat_message_files"."position" BETWEEN 0 AND 4)
);
--> statement-breakpoint
INSERT INTO "chat_message_files" ("chat_message_id", "position", "file_id")
SELECT "id", 0, "file_id" FROM "chat_messages" WHERE "file_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "chat_message_images" ADD COLUMN "position" integer;
--> statement-breakpoint
UPDATE "chat_message_images" SET "position" = 0;
--> statement-breakpoint
ALTER TABLE "chat_message_images" ALTER COLUMN "position" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "chat_message_images" DROP CONSTRAINT "chat_message_images_pkey";
--> statement-breakpoint
ALTER TABLE "chat_message_images" ADD CONSTRAINT "chat_message_images_chat_message_id_position_pk" PRIMARY KEY("chat_message_id", "position");
--> statement-breakpoint
ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_messages_private_image_scope";
--> statement-breakpoint
ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_messages_body";
--> statement-breakpoint
ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_messages_file_id_files_id_fk";
--> statement-breakpoint
ALTER TABLE "chat_message_files" ADD CONSTRAINT "chat_message_files_chat_message_id_chat_messages_id_fk" FOREIGN KEY ("chat_message_id") REFERENCES "public"."chat_messages"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "chat_message_files" ADD CONSTRAINT "chat_message_files_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "chat_message_files_file_idx" ON "chat_message_files" USING btree ("file_id");
--> statement-breakpoint
ALTER TABLE "chat_message_images" ADD CONSTRAINT "chat_message_images_chat_message_id_chat_messages_id_fk" FOREIGN KEY ("chat_message_id") REFERENCES "public"."chat_messages"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "chat_message_images" ADD CONSTRAINT "chat_message_images_position" CHECK ("position" BETWEEN 0 AND 4);
--> statement-breakpoint
ALTER TABLE "chat_messages" DROP COLUMN "file_id";
--> statement-breakpoint
ALTER TABLE "chat_messages" DROP COLUMN "chat_image_id";
--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_body" CHECK (char_length("body") <= 2000);
