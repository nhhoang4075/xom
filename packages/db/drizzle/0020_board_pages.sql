CREATE TABLE "board_pages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_pages_name_len" CHECK (char_length("board_pages"."name") BETWEEN 1 AND 60)
);
--> statement-breakpoint
ALTER TABLE "space_items" ADD COLUMN "board_page_id" uuid;--> statement-breakpoint
ALTER TABLE "board_pages" ADD CONSTRAINT "board_pages_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_pages" ADD CONSTRAINT "board_pages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_pages_space_idx" ON "board_pages" USING btree ("space_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "board_pages_id_space_key" ON "board_pages" USING btree ("id","space_id");--> statement-breakpoint
ALTER TABLE "space_items" ADD CONSTRAINT "space_items_board_page_same_space_fk" FOREIGN KEY ("board_page_id","space_id") REFERENCES "public"."board_pages"("id","space_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "space_items_board_page_key" ON "space_items" USING btree ("board_page_id");--> statement-breakpoint
INSERT INTO "board_pages" ("id", "space_id", "name", "created_by", "created_at", "updated_at")
SELECT si."id", si."space_id", 'Trang ' || ROW_NUMBER() OVER (PARTITION BY si."space_id" ORDER BY si."created_at", si."id"), si."placed_by", cd."created_at", cd."updated_at"
FROM "collab_docs" cd
JOIN "space_items" si ON cd."name" = 'space/' || si."space_id"::text || '/board/' || si."id"::text
JOIN "items" i ON i."item_key" = si."item_key" AND i."function" = 'whiteboard'
WHERE cd."kind" = 'board';--> statement-breakpoint
UPDATE "space_items" si SET "board_page_id" = si."id" FROM "board_pages" bp WHERE bp."id" = si."id" AND bp."space_id" = si."space_id";
