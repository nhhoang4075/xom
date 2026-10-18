CREATE TYPE "public"."post_audience" AS ENUM('members', 'public', 'followers', 'friends');--> statement-breakpoint
ALTER TABLE "posts" DROP CONSTRAINT "posts_space_id_spaces_id_fk";
--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "audience" "post_audience";--> statement-breakpoint
-- existing rows: space posts stay inside the space, personal posts go to followers
UPDATE "posts" SET "audience" = CASE WHEN "space_id" IS NULL THEN 'followers'::"post_audience" ELSE 'members'::"post_audience" END;--> statement-breakpoint
ALTER TABLE "posts" ALTER COLUMN "audience" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_audience_shape" CHECK (("posts"."space_id" IS NOT NULL AND "posts"."audience" IN ('members', 'public'))
       OR ("posts"."space_id" IS NULL AND "posts"."audience" IN ('followers', 'friends', 'public')));