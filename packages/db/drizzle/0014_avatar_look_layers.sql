UPDATE "users" SET "look" = '{}'::jsonb
WHERE "look" <> '{}'::jsonb
  AND NOT COALESCE(
    jsonb_typeof("look" #> '{body,itemKey}') = 'string'
    AND jsonb_typeof("look" #> '{outfit,itemKey}') = 'string'
    AND jsonb_typeof("look" #> '{outfit,variant}') = 'string'
    AND (
      jsonb_typeof("look" -> 'hair') = 'null'
      OR (
        jsonb_typeof("look" #> '{hair,itemKey}') = 'string'
        AND jsonb_typeof("look" #> '{hair,variant}') = 'string'
      )
    ),
    false
  );--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "layer" SET DATA TYPE text;--> statement-breakpoint
UPDATE "items" SET
  "layer" = CASE
    WHEN "layer" IN ('skin', 'eyes') THEN 'body'
    WHEN "layer" IN ('top', 'bottom', 'shoes', 'accessory') THEN 'outfit'
    ELSE "layer"
  END,
  "retired_at" = COALESCE("retired_at", now())
WHERE "kind" = 'wearable';--> statement-breakpoint
DROP TYPE "public"."look_layer";--> statement-breakpoint
CREATE TYPE "public"."look_layer" AS ENUM('body', 'outfit', 'hair');--> statement-breakpoint
ALTER TABLE "items" ALTER COLUMN "layer" SET DATA TYPE "public"."look_layer" USING "layer"::"public"."look_layer";
