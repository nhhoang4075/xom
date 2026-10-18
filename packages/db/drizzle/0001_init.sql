CREATE TYPE "public"."chat_channel" AS ENUM('space', 'zone', 'dm');--> statement-breakpoint
CREATE TYPE "public"."collab_doc_kind" AS ENUM('board', 'note');--> statement-breakpoint
CREATE TYPE "public"."comment_target" AS ENUM('post', 'meetup', 'file');--> statement-breakpoint
CREATE TYPE "public"."currency" AS ENUM('xu', 'xp');--> statement-breakpoint
CREATE TYPE "public"."dir" AS ENUM('down', 'left', 'right', 'up');--> statement-breakpoint
CREATE TYPE "public"."file_source" AS ENUM('upload', 'chat');--> statement-breakpoint
CREATE TYPE "public"."focus_end_reason" AS ENUM('stopped', 'check_missed', 'disconnected', 'replaced');--> statement-breakpoint
CREATE TYPE "public"."follow_target" AS ENUM('user', 'space');--> statement-breakpoint
CREATE TYPE "public"."item_function" AS ENUM('whiteboard', 'note_board', 'calendar', 'cabinet', 'shelf', 'radio', 'projector', 'fame_board', 'recorder', 'mascot');--> statement-breakpoint
CREATE TYPE "public"."item_kind" AS ENUM('furniture', 'wearable');--> statement-breakpoint
CREATE TYPE "public"."ledger_reason" AS ENUM('focus', 'gathering', 'thanks', 'collab_contribution', 'file_shared', 'meetup_hosted', 'meetup_on_time', 'streak', 'quest', 'fund_share', 'fund_contribution', 'purchase', 'refund', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."look_layer" AS ENUM('body', 'skin', 'eyes', 'hair', 'top', 'bottom', 'shoes', 'accessory');--> statement-breakpoint
CREATE TYPE "public"."meetup_kind" AS ENUM('meeting', 'work', 'fun', 'other');--> statement-breakpoint
CREATE TYPE "public"."meetup_visibility" AS ENUM('members', 'invited');--> statement-breakpoint
CREATE TYPE "public"."post_kind" AS ENUM('text', 'recap');--> statement-breakpoint
CREATE TYPE "public"."quest_kind" AS ENUM('weekly', 'pair', 'build');--> statement-breakpoint
CREATE TYPE "public"."quest_scope" AS ENUM('user', 'pair', 'space');--> statement-breakpoint
CREATE TYPE "public"."rhythm" AS ENUM('free', '25_5', '50_10');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('owner', 'admin', 'member', 'guest');--> statement-breakpoint
CREATE TYPE "public"."rsvp_answer" AS ENUM('yes', 'maybe', 'no');--> statement-breakpoint
CREATE TYPE "public"."space_visibility" AS ENUM('public', 'unlisted', 'private');--> statement-breakpoint
CREATE TYPE "public"."streak_kind" AS ENUM('solo', 'pair');--> statement-breakpoint
CREATE TYPE "public"."tree_state" AS ENUM('growing', 'grown', 'wilted');--> statement-breakpoint
CREATE TYPE "public"."wallet_owner" AS ENUM('user', 'space');--> statement-breakpoint
CREATE TYPE "public"."zone_mode" AS ENUM('talk', 'quiet', 'stage');--> statement-breakpoint
CREATE TYPE "public"."zone_privacy" AS ENUM('open', 'private');--> statement-breakpoint
CREATE TABLE "auth_identities" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_subject" text NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_identities_provider" CHECK ("auth_identities"."provider" IN ('google', 'email'))
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"channel" "chat_channel" NOT NULL,
	"space_id" uuid,
	"zone_id" uuid,
	"dm_user_low" uuid,
	"dm_user_high" uuid,
	"author_id" uuid NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"file_id" uuid,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_messages_channel_refs" CHECK (("chat_messages"."channel" = 'space' AND "chat_messages"."space_id" IS NOT NULL AND "chat_messages"."zone_id" IS NULL AND "chat_messages"."dm_user_low" IS NULL AND "chat_messages"."dm_user_high" IS NULL)
       OR ("chat_messages"."channel" = 'zone' AND "chat_messages"."space_id" IS NOT NULL AND "chat_messages"."zone_id" IS NOT NULL AND "chat_messages"."dm_user_low" IS NULL AND "chat_messages"."dm_user_high" IS NULL)
       OR ("chat_messages"."channel" = 'dm' AND "chat_messages"."space_id" IS NULL AND "chat_messages"."zone_id" IS NULL AND "chat_messages"."dm_user_low" < "chat_messages"."dm_user_high"
           AND "chat_messages"."author_id" IN ("chat_messages"."dm_user_low", "chat_messages"."dm_user_high"))),
	CONSTRAINT "chat_messages_body" CHECK (char_length("chat_messages"."body") <= 2000 AND (char_length("chat_messages"."body") > 0 OR "chat_messages"."file_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "collab_docs" (
	"name" text PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"kind" "collab_doc_kind" NOT NULL,
	"yjs_state" "bytea" NOT NULL,
	"text_preview" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collab_docs_name_shape" CHECK ("collab_docs"."name" ~ ('^space/' || "collab_docs"."space_id"::text || '/' || "collab_docs"."kind"::text || '/[0-9a-f-]{36}$'))
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"author_id" uuid NOT NULL,
	"target_kind" "comment_target" NOT NULL,
	"post_id" uuid,
	"meetup_id" uuid,
	"file_id" uuid,
	"body" text NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comments_target_shape" CHECK (num_nonnulls("comments"."post_id", "comments"."meetup_id", "comments"."file_id") = 1 AND (
            ("comments"."target_kind" = 'post' AND "comments"."post_id" IS NOT NULL)
         OR ("comments"."target_kind" = 'meetup' AND "comments"."meetup_id" IS NOT NULL)
         OR ("comments"."target_kind" = 'file' AND "comments"."file_id" IS NOT NULL))),
	CONSTRAINT "comments_body_len" CHECK (char_length("comments"."body") BETWEEN 1 AND 2000)
);
--> statement-breakpoint
CREATE TABLE "file_opens" (
	"file_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"first_opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "file_opens_file_id_user_id_pk" PRIMARY KEY("file_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"zone_id" uuid,
	"folder" text,
	"name" text NOT NULL,
	"object_key" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"mime" text NOT NULL,
	"sha256" text,
	"source" "file_source" DEFAULT 'upload' NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"uploaded_by" uuid,
	"completed_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_size_positive" CHECK ("files"."size_bytes" > 0),
	CONSTRAINT "files_name_len" CHECK (char_length("files"."name") BETWEEN 1 AND 200),
	CONSTRAINT "files_sha256_hex" CHECK ("files"."sha256" IS NULL OR "files"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "files_chat_in_cabinet" CHECK ("files"."source" <> 'chat' OR "files"."zone_id" IS NULL),
	CONSTRAINT "files_pin_on_shelf" CHECK (NOT "files"."pinned" OR "files"."zone_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "focus_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"space_id" uuid NOT NULL,
	"zone_id" uuid,
	"rhythm" "rhythm" DEFAULT 'free' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"end_reason" "focus_end_reason",
	"focused_seconds" integer,
	"camera_focus_seconds" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "focus_sessions_end_pair" CHECK (("focus_sessions"."ended_at" IS NULL) = ("focus_sessions"."end_reason" IS NULL)),
	CONSTRAINT "focus_sessions_time_order" CHECK ("focus_sessions"."ended_at" IS NULL OR "focus_sessions"."ended_at" >= "focus_sessions"."started_at"),
	CONSTRAINT "focus_sessions_confirmed_order" CHECK ("focus_sessions"."last_confirmed_at" >= "focus_sessions"."started_at"),
	CONSTRAINT "focus_sessions_seconds" CHECK ("focus_sessions"."focused_seconds" IS NULL OR "focus_sessions"."focused_seconds" >= 0)
);
--> statement-breakpoint
CREATE TABLE "follows" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"follower_id" uuid NOT NULL,
	"target_kind" "follow_target" NOT NULL,
	"target_user_id" uuid,
	"target_space_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follows_target_shape" CHECK (("follows"."target_kind" = 'user' AND "follows"."target_user_id" IS NOT NULL AND "follows"."target_space_id" IS NULL AND "follows"."target_user_id" <> "follows"."follower_id")
       OR ("follows"."target_kind" = 'space' AND "follows"."target_space_id" IS NOT NULL AND "follows"."target_user_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "gathering_members" (
	"gathering_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	"left_at" timestamp with time zone,
	"present_seconds" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gathering_members_gathering_id_user_id_pk" PRIMARY KEY("gathering_id","user_id"),
	CONSTRAINT "gathering_members_seconds" CHECK ("gathering_members"."present_seconds" >= 0)
);
--> statement-breakpoint
CREATE TABLE "gatherings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"zone_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"peak_members" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gatherings_time_order" CHECK ("gatherings"."ended_at" IS NULL OR "gatherings"."ended_at" >= "gatherings"."started_at"),
	CONSTRAINT "gatherings_peak" CHECK ("gatherings"."peak_members" >= 3)
);
--> statement-breakpoint
CREATE TABLE "guestbook_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guestbook_entries_body_len" CHECK (char_length("guestbook_entries"."body") BETWEEN 1 AND 500)
);
--> statement-breakpoint
CREATE TABLE "items" (
	"item_key" text PRIMARY KEY NOT NULL,
	"kind" "item_kind" NOT NULL,
	"function" "item_function",
	"layer" "look_layer",
	"name" text NOT NULL,
	"price" integer,
	"footprint_w" smallint,
	"footprint_h" smallint,
	"utility" smallint DEFAULT 0 NOT NULL,
	"scenery" smallint DEFAULT 0 NOT NULL,
	"min_space_level" smallint DEFAULT 1 NOT NULL,
	"max_level" smallint DEFAULT 1 NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "items_key_format" CHECK ("items"."item_key" ~ '^[a-z0-9_]+$'),
	CONSTRAINT "items_price_nonneg" CHECK ("items"."price" IS NULL OR "items"."price" >= 0),
	CONSTRAINT "items_kind_shape" CHECK (("items"."kind" = 'furniture' AND "items"."layer" IS NULL AND "items"."footprint_w" > 0 AND "items"."footprint_h" > 0)
       OR ("items"."kind" = 'wearable' AND "items"."layer" IS NOT NULL AND "items"."function" IS NULL)),
	CONSTRAINT "items_levels" CHECK ("items"."min_space_level" BETWEEN 1 AND 4 AND "items"."max_level" BETWEEN 1 AND 3)
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"wallet_id" uuid NOT NULL,
	"delta" bigint NOT NULL,
	"balance_after" bigint NOT NULL,
	"reason" "ledger_reason" NOT NULL,
	"idempotency_key" text NOT NULL,
	"ref_kind" text,
	"ref_id" uuid,
	"actor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entries_delta_nonzero" CHECK ("ledger_entries"."delta" <> 0),
	CONSTRAINT "ledger_entries_balance_nonneg" CHECK ("ledger_entries"."balance_after" >= 0),
	CONSTRAINT "ledger_entries_ref_pair" CHECK (("ledger_entries"."ref_kind" IS NULL) = ("ledger_entries"."ref_id" IS NULL)),
	CONSTRAINT "ledger_entries_key_len" CHECK (char_length("ledger_entries"."idempotency_key") BETWEEN 8 AND 200)
);
--> statement-breakpoint
CREATE TABLE "meetup_attendance" (
	"meetup_id" uuid NOT NULL,
	"occurrence_starts_at" timestamp with time zone NOT NULL,
	"user_id" uuid NOT NULL,
	"first_entered_at" timestamp with time zone NOT NULL,
	"present_seconds" integer DEFAULT 0 NOT NULL,
	"on_time" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meetup_attendance_meetup_id_occurrence_starts_at_user_id_pk" PRIMARY KEY("meetup_id","occurrence_starts_at","user_id"),
	CONSTRAINT "meetup_attendance_seconds" CHECK ("meetup_attendance"."present_seconds" >= 0)
);
--> statement-breakpoint
CREATE TABLE "meetup_rsvps" (
	"meetup_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"answer" "rsvp_answer",
	"invited" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meetup_rsvps_meetup_id_user_id_pk" PRIMARY KEY("meetup_id","user_id"),
	CONSTRAINT "meetup_rsvps_has_meaning" CHECK ("meetup_rsvps"."answer" IS NOT NULL OR "meetup_rsvps"."invited")
);
--> statement-breakpoint
CREATE TABLE "meetups" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"zone_id" uuid,
	"host_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"kind" "meetup_kind" DEFAULT 'other' NOT NULL,
	"visibility" "meetup_visibility" DEFAULT 'members' NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"rrule" text,
	"timezone" text DEFAULT 'Asia/Ho_Chi_Minh' NOT NULL,
	"series_ends_at" timestamp with time zone,
	"reserve_zone" boolean DEFAULT false NOT NULL,
	"notes_doc_name" text,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meetups_time_order" CHECK ("meetups"."ends_at" > "meetups"."starts_at"),
	CONSTRAINT "meetups_title_len" CHECK (char_length("meetups"."title") BETWEEN 1 AND 120),
	CONSTRAINT "meetups_reserve_needs_zone" CHECK (NOT "meetups"."reserve_zone" OR "meetups"."zone_id" IS NOT NULL),
	CONSTRAINT "meetups_series_end" CHECK ("meetups"."series_ends_at" IS NULL OR "meetups"."series_ends_at" >= "meetups"."ends_at")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"space_id" uuid,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"dedupe_key" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_kind_format" CHECK ("notifications"."kind" ~ '^[a-z0-9_.]+$')
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"author_id" uuid NOT NULL,
	"space_id" uuid,
	"kind" "post_kind" DEFAULT 'text' NOT NULL,
	"body" text NOT NULL,
	"media" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"recap_ref_kind" text,
	"recap_ref_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "posts_body_len" CHECK (char_length("posts"."body") <= 5000),
	CONSTRAINT "posts_recap_shape" CHECK (("posts"."kind" = 'recap' AND "posts"."recap_ref_kind" IN ('gathering', 'meetup', 'focus_session') AND "posts"."recap_ref_id" IS NOT NULL)
       OR ("posts"."kind" = 'text' AND "posts"."recap_ref_kind" IS NULL AND "posts"."recap_ref_id" IS NULL)),
	CONSTRAINT "posts_media_array" CHECK (jsonb_typeof("posts"."media") = 'array')
);
--> statement-breakpoint
CREATE TABLE "quest_progress" (
	"quest_id" uuid NOT NULL,
	"metric" text NOT NULL,
	"value" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quest_progress_quest_id_metric_pk" PRIMARY KEY("quest_id","metric"),
	CONSTRAINT "quest_progress_metric_format" CHECK ("quest_progress"."metric" ~ '^[a-z0-9_]+$'),
	CONSTRAINT "quest_progress_value_nonneg" CHECK ("quest_progress"."value" >= 0)
);
--> statement-breakpoint
CREATE TABLE "quests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"quest_key" text NOT NULL,
	"scope" "quest_scope" NOT NULL,
	"kind" "quest_kind" NOT NULL,
	"space_id" uuid,
	"user_id" uuid,
	"partner_id" uuid,
	"area_key" text,
	"goal" jsonb NOT NULL,
	"reward_xu" integer DEFAULT 0 NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quests_key_format" CHECK ("quests"."quest_key" ~ '^[a-z0-9_]+$'),
	CONSTRAINT "quests_scope_shape" CHECK (("quests"."scope" = 'user' AND "quests"."user_id" IS NOT NULL AND "quests"."partner_id" IS NULL)
       OR ("quests"."scope" = 'pair' AND "quests"."user_id" < "quests"."partner_id")
       OR ("quests"."scope" = 'space' AND "quests"."space_id" IS NOT NULL AND "quests"."user_id" IS NULL AND "quests"."partner_id" IS NULL)),
	CONSTRAINT "quests_build_shape" CHECK (("quests"."kind" = 'build') = ("quests"."area_key" IS NOT NULL) AND ("quests"."kind" <> 'build' OR "quests"."scope" = 'space')),
	CONSTRAINT "quests_reward_nonneg" CHECK ("quests"."reward_xu" >= 0)
);
--> statement-breakpoint
CREATE TABLE "reactions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"post_id" uuid,
	"comment_id" uuid,
	"emoji" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reactions_one_target" CHECK (num_nonnulls("reactions"."post_id", "reactions"."comment_id") = 1),
	CONSTRAINT "reactions_emoji_len" CHECK (char_length("reactions"."emoji") BETWEEN 1 AND 16)
);
--> statement-breakpoint
CREATE TABLE "refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"family_id" uuid NOT NULL,
	"user_agent" text,
	"expires_at" timestamp with time zone NOT NULL,
	"rotated_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "space_areas" (
	"space_id" uuid NOT NULL,
	"area_key" text NOT NULL,
	"unlocked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"quest_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "space_areas_space_id_area_key_pk" PRIMARY KEY("space_id","area_key"),
	CONSTRAINT "space_areas_key_format" CHECK ("space_areas"."area_key" ~ '^[a-z0-9-]+$')
);
--> statement-breakpoint
CREATE TABLE "space_invites" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"code" text NOT NULL,
	"role" "role" DEFAULT 'member' NOT NULL,
	"created_by" uuid NOT NULL,
	"max_uses" integer,
	"use_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "space_invites_role_not_owner" CHECK ("space_invites"."role" <> 'owner'),
	CONSTRAINT "space_invites_uses" CHECK ("space_invites"."use_count" >= 0 AND ("space_invites"."max_uses" IS NULL OR "space_invites"."use_count" <= "space_invites"."max_uses"))
);
--> statement-breakpoint
CREATE TABLE "space_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"item_key" text NOT NULL,
	"zone_id" uuid,
	"tx" integer NOT NULL,
	"ty" integer NOT NULL,
	"dir" "dir" DEFAULT 'down' NOT NULL,
	"builtin" boolean DEFAULT false NOT NULL,
	"template_object_key" text,
	"level" smallint DEFAULT 1 NOT NULL,
	"state" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"placed_by" uuid,
	"ledger_entry_id" uuid,
	"vote_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "space_items_tile_nonneg" CHECK ("space_items"."tx" >= 0 AND "space_items"."ty" >= 0),
	CONSTRAINT "space_items_level" CHECK ("space_items"."level" BETWEEN 1 AND 3),
	CONSTRAINT "space_items_origin" CHECK (("space_items"."builtin" AND "space_items"."template_object_key" IS NOT NULL AND "space_items"."ledger_entry_id" IS NULL)
       OR (NOT "space_items"."builtin" AND "space_items"."template_object_key" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "space_members" (
	"space_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "role" DEFAULT 'member' NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"invite_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "space_members_space_id_user_id_pk" PRIMARY KEY("space_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "spaces" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text,
	"name" text NOT NULL,
	"description" text,
	"visibility" "space_visibility" DEFAULT 'private' NOT NULL,
	"template_key" text NOT NULL,
	"template_version" integer DEFAULT 1 NOT NULL,
	"photo_key" text,
	"created_by" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "spaces_slug_format" CHECK ("spaces"."slug" IS NULL OR "spaces"."slug" ~ '^[a-z0-9-]{3,40}$'),
	CONSTRAINT "spaces_name_len" CHECK (char_length("spaces"."name") BETWEEN 1 AND 60),
	CONSTRAINT "spaces_template_key_format" CHECK ("spaces"."template_key" ~ '^[a-z0-9_]+$')
);
--> statement-breakpoint
CREATE TABLE "streaks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"kind" "streak_kind" NOT NULL,
	"user_id" uuid NOT NULL,
	"partner_id" uuid,
	"current" integer DEFAULT 0 NOT NULL,
	"best" integer DEFAULT 0 NOT NULL,
	"last_day" date,
	"freezes_left" smallint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "streaks_shape" CHECK (("streaks"."kind" = 'solo' AND "streaks"."partner_id" IS NULL) OR ("streaks"."kind" = 'pair' AND "streaks"."user_id" < "streaks"."partner_id")),
	CONSTRAINT "streaks_numbers" CHECK ("streaks"."current" >= 0 AND "streaks"."best" >= "streaks"."current" AND "streaks"."freezes_left" >= 0)
);
--> statement-breakpoint
CREATE TABLE "thanks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid,
	"from_user_id" uuid NOT NULL,
	"to_user_id" uuid NOT NULL,
	"file_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "thanks_not_self" CHECK ("thanks"."from_user_id" <> "thanks"."to_user_id"),
	CONSTRAINT "thanks_note_len" CHECK ("thanks"."note" IS NULL OR char_length("thanks"."note") <= 280)
);
--> statement-breakpoint
CREATE TABLE "trees" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"focus_session_id" uuid NOT NULL,
	"species" text NOT NULL,
	"state" "tree_state" DEFAULT 'growing' NOT NULL,
	"tx" integer,
	"ty" integer,
	"grown_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trees_tile_pair" CHECK (("trees"."tx" IS NULL) = ("trees"."ty" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "user_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"item_key" text NOT NULL,
	"ledger_entry_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"handle" text NOT NULL,
	"email" text,
	"display_name" text NOT NULL,
	"photo_key" text,
	"bio" text,
	"look" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"deletion_requested_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_handle_format" CHECK ("users"."handle" ~ '^[a-z0-9_]{3,30}$'),
	CONSTRAINT "users_email_lower" CHECK ("users"."email" IS NULL OR "users"."email" = lower("users"."email")),
	CONSTRAINT "users_email_present" CHECK ("users"."deleted_at" IS NOT NULL OR "users"."email" IS NOT NULL),
	CONSTRAINT "users_display_name_len" CHECK (char_length("users"."display_name") BETWEEN 1 AND 50),
	CONSTRAINT "users_bio_len" CHECK ("users"."bio" IS NULL OR char_length("users"."bio") <= 500)
);
--> statement-breakpoint
CREATE TABLE "vote_ballots" (
	"vote_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"approve" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vote_ballots_vote_id_user_id_pk" PRIMARY KEY("vote_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "votes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"item_key" text NOT NULL,
	"price" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"required_yes" integer NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"space_item_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "votes_status" CHECK ("votes"."status" IN ('open', 'passed', 'rejected', 'expired', 'cancelled')),
	CONSTRAINT "votes_decided" CHECK (("votes"."status" = 'open') = ("votes"."decided_at" IS NULL)),
	CONSTRAINT "votes_numbers" CHECK ("votes"."price" > 0 AND "votes"."required_yes" > 0)
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_kind" "wallet_owner" NOT NULL,
	"user_id" uuid,
	"space_id" uuid,
	"currency" "currency" NOT NULL,
	"balance" bigint DEFAULT 0 NOT NULL,
	"lifetime_earned" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallets_balance_nonneg" CHECK ("wallets"."balance" >= 0),
	CONSTRAINT "wallets_lifetime_nonneg" CHECK ("wallets"."lifetime_earned" >= 0),
	CONSTRAINT "wallets_owner_shape" CHECK (("wallets"."owner_kind" = 'user' AND "wallets"."user_id" IS NOT NULL AND "wallets"."space_id" IS NULL)
       OR ("wallets"."owner_kind" = 'space' AND "wallets"."space_id" IS NOT NULL AND "wallets"."user_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "zone_access" (
	"zone_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"granted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zone_access_zone_id_user_id_pk" PRIMARY KEY("zone_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "zone_visits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"zone_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"entered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zone_visits_time_order" CHECK ("zone_visits"."left_at" IS NULL OR "zone_visits"."left_at" >= "zone_visits"."entered_at")
);
--> statement-breakpoint
CREATE TABLE "zones" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"space_id" uuid NOT NULL,
	"zone_key" text NOT NULL,
	"name" text NOT NULL,
	"privacy" "zone_privacy" DEFAULT 'open' NOT NULL,
	"mode" "zone_mode" DEFAULT 'talk' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zones_id_space_key" UNIQUE("id","space_id"),
	CONSTRAINT "zones_key_format" CHECK ("zones"."zone_key" ~ '^[a-z0-9-]+$'),
	CONSTRAINT "zones_name_len" CHECK (char_length("zones"."name") BETWEEN 1 AND 40)
);
--> statement-breakpoint
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_dm_user_low_users_id_fk" FOREIGN KEY ("dm_user_low") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_dm_user_high_users_id_fk" FOREIGN KEY ("dm_user_high") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_zone_same_space_fk" FOREIGN KEY ("zone_id","space_id") REFERENCES "public"."zones"("id","space_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collab_docs" ADD CONSTRAINT "collab_docs_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_meetup_id_meetups_id_fk" FOREIGN KEY ("meetup_id") REFERENCES "public"."meetups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_opens" ADD CONSTRAINT "file_opens_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_opens" ADD CONSTRAINT "file_opens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_zone_same_space_fk" FOREIGN KEY ("zone_id","space_id") REFERENCES "public"."zones"("id","space_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_zone_same_space_fk" FOREIGN KEY ("zone_id","space_id") REFERENCES "public"."zones"("id","space_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_follower_id_users_id_fk" FOREIGN KEY ("follower_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_target_space_id_spaces_id_fk" FOREIGN KEY ("target_space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gathering_members" ADD CONSTRAINT "gathering_members_gathering_id_gatherings_id_fk" FOREIGN KEY ("gathering_id") REFERENCES "public"."gatherings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gathering_members" ADD CONSTRAINT "gathering_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gatherings" ADD CONSTRAINT "gatherings_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gatherings" ADD CONSTRAINT "gatherings_zone_same_space_fk" FOREIGN KEY ("zone_id","space_id") REFERENCES "public"."zones"("id","space_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guestbook_entries" ADD CONSTRAINT "guestbook_entries_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guestbook_entries" ADD CONSTRAINT "guestbook_entries_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "public"."wallets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetup_attendance" ADD CONSTRAINT "meetup_attendance_meetup_id_meetups_id_fk" FOREIGN KEY ("meetup_id") REFERENCES "public"."meetups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetup_attendance" ADD CONSTRAINT "meetup_attendance_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetup_rsvps" ADD CONSTRAINT "meetup_rsvps_meetup_id_meetups_id_fk" FOREIGN KEY ("meetup_id") REFERENCES "public"."meetups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetup_rsvps" ADD CONSTRAINT "meetup_rsvps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetups" ADD CONSTRAINT "meetups_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetups" ADD CONSTRAINT "meetups_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetups" ADD CONSTRAINT "meetups_zone_same_space_fk" FOREIGN KEY ("zone_id","space_id") REFERENCES "public"."zones"("id","space_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quest_progress" ADD CONSTRAINT "quest_progress_quest_id_quests_id_fk" FOREIGN KEY ("quest_id") REFERENCES "public"."quests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_partner_id_users_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_areas" ADD CONSTRAINT "space_areas_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_areas" ADD CONSTRAINT "space_areas_quest_id_quests_id_fk" FOREIGN KEY ("quest_id") REFERENCES "public"."quests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_invites" ADD CONSTRAINT "space_invites_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_invites" ADD CONSTRAINT "space_invites_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_items" ADD CONSTRAINT "space_items_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_items" ADD CONSTRAINT "space_items_item_key_items_item_key_fk" FOREIGN KEY ("item_key") REFERENCES "public"."items"("item_key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_items" ADD CONSTRAINT "space_items_placed_by_users_id_fk" FOREIGN KEY ("placed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_items" ADD CONSTRAINT "space_items_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_items" ADD CONSTRAINT "space_items_vote_id_votes_id_fk" FOREIGN KEY ("vote_id") REFERENCES "public"."votes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_items" ADD CONSTRAINT "space_items_zone_same_space_fk" FOREIGN KEY ("zone_id","space_id") REFERENCES "public"."zones"("id","space_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_members" ADD CONSTRAINT "space_members_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_members" ADD CONSTRAINT "space_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_members" ADD CONSTRAINT "space_members_invite_id_space_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."space_invites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spaces" ADD CONSTRAINT "spaces_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streaks" ADD CONSTRAINT "streaks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streaks" ADD CONSTRAINT "streaks_partner_id_users_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thanks" ADD CONSTRAINT "thanks_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thanks" ADD CONSTRAINT "thanks_from_user_id_users_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thanks" ADD CONSTRAINT "thanks_to_user_id_users_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thanks" ADD CONSTRAINT "thanks_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trees" ADD CONSTRAINT "trees_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trees" ADD CONSTRAINT "trees_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trees" ADD CONSTRAINT "trees_focus_session_id_focus_sessions_id_fk" FOREIGN KEY ("focus_session_id") REFERENCES "public"."focus_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_items" ADD CONSTRAINT "user_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_items" ADD CONSTRAINT "user_items_item_key_items_item_key_fk" FOREIGN KEY ("item_key") REFERENCES "public"."items"("item_key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_items" ADD CONSTRAINT "user_items_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vote_ballots" ADD CONSTRAINT "vote_ballots_vote_id_votes_id_fk" FOREIGN KEY ("vote_id") REFERENCES "public"."votes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vote_ballots" ADD CONSTRAINT "vote_ballots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_item_key_items_item_key_fk" FOREIGN KEY ("item_key") REFERENCES "public"."items"("item_key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_space_item_id_space_items_id_fk" FOREIGN KEY ("space_item_id") REFERENCES "public"."space_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zone_access" ADD CONSTRAINT "zone_access_zone_id_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."zones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zone_access" ADD CONSTRAINT "zone_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zone_access" ADD CONSTRAINT "zone_access_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zone_visits" ADD CONSTRAINT "zone_visits_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zone_visits" ADD CONSTRAINT "zone_visits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zone_visits" ADD CONSTRAINT "zone_visits_zone_same_space_fk" FOREIGN KEY ("zone_id","space_id") REFERENCES "public"."zones"("id","space_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zones" ADD CONSTRAINT "zones_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auth_identities_provider_subject_key" ON "auth_identities" USING btree ("provider","provider_subject");--> statement-breakpoint
CREATE UNIQUE INDEX "auth_identities_user_provider_key" ON "auth_identities" USING btree ("user_id","provider");--> statement-breakpoint
CREATE INDEX "chat_messages_space_idx" ON "chat_messages" USING btree ("space_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "chat_messages"."channel" = 'space';--> statement-breakpoint
CREATE INDEX "chat_messages_zone_idx" ON "chat_messages" USING btree ("zone_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "chat_messages"."channel" = 'zone';--> statement-breakpoint
CREATE INDEX "chat_messages_dm_idx" ON "chat_messages" USING btree ("dm_user_low","dm_user_high","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "chat_messages"."channel" = 'dm';--> statement-breakpoint
CREATE INDEX "chat_messages_author_idx" ON "chat_messages" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "collab_docs_space_idx" ON "collab_docs" USING btree ("space_id","kind");--> statement-breakpoint
CREATE INDEX "comments_post_idx" ON "comments" USING btree ("post_id","created_at") WHERE "comments"."post_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "comments_meetup_idx" ON "comments" USING btree ("meetup_id","created_at") WHERE "comments"."meetup_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "comments_file_idx" ON "comments" USING btree ("file_id","created_at") WHERE "comments"."file_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "comments_author_idx" ON "comments" USING btree ("author_id");--> statement-breakpoint
CREATE UNIQUE INDEX "files_object_key" ON "files" USING btree ("object_key");--> statement-breakpoint
CREATE INDEX "files_space_zone_idx" ON "files" USING btree ("space_id","zone_id","created_at" DESC NULLS FIRST) WHERE "files"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "files_uploader_idx" ON "files" USING btree ("uploaded_by");--> statement-breakpoint
CREATE INDEX "files_deleted_idx" ON "files" USING btree ("deleted_at") WHERE "files"."deleted_at" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "focus_sessions_one_open_per_user" ON "focus_sessions" USING btree ("user_id") WHERE "focus_sessions"."ended_at" IS NULL;--> statement-breakpoint
CREATE INDEX "focus_sessions_user_time_idx" ON "focus_sessions" USING btree ("user_id","started_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "focus_sessions_space_time_idx" ON "focus_sessions" USING btree ("space_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "follows_user_key" ON "follows" USING btree ("follower_id","target_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "follows_space_key" ON "follows" USING btree ("follower_id","target_space_id");--> statement-breakpoint
CREATE INDEX "follows_target_user_idx" ON "follows" USING btree ("target_user_id") WHERE "follows"."target_user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "follows_target_space_idx" ON "follows" USING btree ("target_space_id") WHERE "follows"."target_space_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "gathering_members_user_idx" ON "gathering_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "gatherings_zone_time_idx" ON "gatherings" USING btree ("zone_id","started_at");--> statement-breakpoint
CREATE INDEX "gatherings_space_time_idx" ON "gatherings" USING btree ("space_id","started_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "gatherings_one_open_per_zone" ON "gatherings" USING btree ("zone_id") WHERE "gatherings"."ended_at" IS NULL;--> statement-breakpoint
CREATE INDEX "guestbook_entries_space_idx" ON "guestbook_entries" USING btree ("space_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_idempotency_key" ON "ledger_entries" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "ledger_entries_wallet_idx" ON "ledger_entries" USING btree ("wallet_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "ledger_entries_ref_idx" ON "ledger_entries" USING btree ("ref_kind","ref_id");--> statement-breakpoint
CREATE INDEX "meetup_attendance_user_idx" ON "meetup_attendance" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "meetup_rsvps_user_idx" ON "meetup_rsvps" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "meetups_space_time_idx" ON "meetups" USING btree ("space_id","starts_at");--> statement-breakpoint
CREATE INDEX "meetups_zone_time_idx" ON "meetups" USING btree ("zone_id","starts_at") WHERE "meetups"."zone_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "meetups_host_idx" ON "meetups" USING btree ("host_id");--> statement-breakpoint
CREATE INDEX "notifications_user_time_idx" ON "notifications" USING btree ("user_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "notifications_unread_idx" ON "notifications" USING btree ("user_id") WHERE "notifications"."read_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_dedupe_key" ON "notifications" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "posts_author_time_idx" ON "posts" USING btree ("author_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "posts"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "posts_space_time_idx" ON "posts" USING btree ("space_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "posts"."deleted_at" IS NULL AND "posts"."space_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "quests_space_idx" ON "quests" USING btree ("space_id","starts_at" DESC NULLS FIRST) WHERE "quests"."space_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "quests_user_idx" ON "quests" USING btree ("user_id","starts_at" DESC NULLS FIRST) WHERE "quests"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "quests_build_area_key" ON "quests" USING btree ("space_id","area_key") WHERE "quests"."kind" = 'build';--> statement-breakpoint
CREATE UNIQUE INDEX "reactions_post_key" ON "reactions" USING btree ("post_id","user_id","emoji");--> statement-breakpoint
CREATE UNIQUE INDEX "reactions_comment_key" ON "reactions" USING btree ("comment_id","user_id","emoji");--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "refresh_tokens_user_idx" ON "refresh_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "refresh_tokens_family_idx" ON "refresh_tokens" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "refresh_tokens_expires_idx" ON "refresh_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "space_invites_code_key" ON "space_invites" USING btree ("code");--> statement-breakpoint
CREATE INDEX "space_invites_space_idx" ON "space_invites" USING btree ("space_id");--> statement-breakpoint
CREATE INDEX "space_items_space_idx" ON "space_items" USING btree ("space_id");--> statement-breakpoint
CREATE INDEX "space_items_zone_idx" ON "space_items" USING btree ("zone_id") WHERE "space_items"."zone_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "space_items_ledger_key" ON "space_items" USING btree ("ledger_entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "space_items_template_object_key" ON "space_items" USING btree ("space_id","template_object_key");--> statement-breakpoint
CREATE INDEX "space_members_user_idx" ON "space_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "space_members_one_owner" ON "space_members" USING btree ("space_id") WHERE "space_members"."role" = 'owner';--> statement-breakpoint
CREATE UNIQUE INDEX "spaces_slug_key" ON "spaces" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "spaces_visibility_idx" ON "spaces" USING btree ("visibility","created_at") WHERE "spaces"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "streaks_solo_key" ON "streaks" USING btree ("user_id") WHERE "streaks"."kind" = 'solo';--> statement-breakpoint
CREATE UNIQUE INDEX "streaks_pair_key" ON "streaks" USING btree ("user_id","partner_id") WHERE "streaks"."kind" = 'pair';--> statement-breakpoint
CREATE INDEX "streaks_partner_idx" ON "streaks" USING btree ("partner_id") WHERE "streaks"."partner_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "thanks_to_time_idx" ON "thanks" USING btree ("to_user_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "thanks_from_time_idx" ON "thanks" USING btree ("from_user_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "thanks_space_time_idx" ON "thanks" USING btree ("space_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "trees_focus_session_key" ON "trees" USING btree ("focus_session_id");--> statement-breakpoint
CREATE INDEX "trees_space_idx" ON "trees" USING btree ("space_id","created_at");--> statement-breakpoint
CREATE INDEX "trees_user_idx" ON "trees" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_items_user_item_key" ON "user_items" USING btree ("user_id","item_key");--> statement-breakpoint
CREATE UNIQUE INDEX "user_items_ledger_key" ON "user_items" USING btree ("ledger_entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_handle_key" ON "users" USING btree ("handle");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_key" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "votes_space_idx" ON "votes" USING btree ("space_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "votes_one_open_per_item" ON "votes" USING btree ("space_id","item_key") WHERE "votes"."status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "wallets_user_currency_key" ON "wallets" USING btree ("user_id","currency");--> statement-breakpoint
CREATE UNIQUE INDEX "wallets_space_currency_key" ON "wallets" USING btree ("space_id","currency");--> statement-breakpoint
CREATE INDEX "zone_access_user_idx" ON "zone_access" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "zone_visits_zone_time_idx" ON "zone_visits" USING btree ("zone_id","entered_at");--> statement-breakpoint
CREATE INDEX "zone_visits_user_time_idx" ON "zone_visits" USING btree ("user_id","entered_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "zone_visits_open_idx" ON "zone_visits" USING btree ("zone_id") WHERE "zone_visits"."left_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "zone_visits_one_open_per_user_space" ON "zone_visits" USING btree ("user_id","space_id") WHERE "zone_visits"."left_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "zones_space_key_key" ON "zones" USING btree ("space_id","zone_key");