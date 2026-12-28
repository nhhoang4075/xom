CREATE TABLE "table_tennis_results" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"winner_id" uuid NOT NULL,
	"loser_id" uuid NOT NULL,
	"winner_score" smallint NOT NULL,
	"loser_score" smallint NOT NULL,
	"finished_at" timestamp with time zone NOT NULL,
	CONSTRAINT "table_tennis_results_two_players" CHECK ("table_tennis_results"."winner_id" <> "table_tennis_results"."loser_id")
);
--> statement-breakpoint
ALTER TABLE "table_tennis_results" ADD CONSTRAINT "table_tennis_results_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_tennis_results" ADD CONSTRAINT "table_tennis_results_winner_id_users_id_fk" FOREIGN KEY ("winner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_tennis_results" ADD CONSTRAINT "table_tennis_results_loser_id_users_id_fk" FOREIGN KEY ("loser_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "table_tennis_results_space_idx" ON "table_tennis_results" USING btree ("space_id");