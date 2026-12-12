CREATE TABLE "wallet_changes" (
	"ledger_entry_id" uuid PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN "pending_space_levels" jsonb;
--> statement-breakpoint
ALTER TABLE "wallet_changes" ADD CONSTRAINT "wallet_changes_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "wallets_pending_space_levels_idx" ON "wallets" USING btree ("id") WHERE "wallets"."pending_space_levels" IS NOT NULL;
--> statement-breakpoint
UPDATE "wallets" AS w
SET "lifetime_earned" = (
  SELECT COALESCE(SUM(e."delta"), 0)
  FROM "ledger_entries" AS e
  WHERE e."wallet_id" = w."id" AND e."reason" IN ('fund_share', 'fund_contribution')
)
WHERE w."owner_kind" = 'space' AND w."currency" = 'coin';
