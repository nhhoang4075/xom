/**
 * Postgres enum types built from the shared arrays in @xom/protocol/enums.
 * Never retype values here. Adding a value = add it to the array (glossary first),
 * then `bun run generate` emits `ALTER TYPE ... ADD VALUE`. Removing/renaming a value
 * is a multi-step migration (see spec/06-data.md §Migration).
 */
import {
  CHAT_CHANNELS,
  COLLAB_DOC_KINDS,
  COMMENT_TARGETS,
  CURRENCIES,
  DIRS,
  FILE_SOURCES,
  FOCUS_END_REASONS,
  FOLLOW_TARGETS,
  ITEM_FUNCTIONS,
  ITEM_KINDS,
  LEDGER_REASONS,
  LOOK_LAYERS,
  MEETUP_KINDS,
  MEETUP_VISIBILITIES,
  POST_AUDIENCES,
  POST_KINDS,
  QUEST_KINDS,
  QUEST_SCOPES,
  REPORT_REASONS,
  REPORT_STATES,
  REPORT_TARGETS,
  RHYTHMS,
  ROLES,
  RSVP_ANSWERS,
  SPACE_VISIBILITIES,
  STREAK_KINDS,
  TREE_STATES,
  WALLET_OWNERS,
  ZONE_MODES,
  ZONE_PRIVACIES,
} from "@xom/protocol/enums";
import { pgEnum } from "drizzle-orm/pg-core";

export const dirEnum = pgEnum("dir", DIRS);
export const spaceVisibilityEnum = pgEnum("space_visibility", SPACE_VISIBILITIES);
export const roleEnum = pgEnum("role", ROLES);
export const zonePrivacyEnum = pgEnum("zone_privacy", ZONE_PRIVACIES);
export const zoneModeEnum = pgEnum("zone_mode", ZONE_MODES);
export const lookLayerEnum = pgEnum("look_layer", LOOK_LAYERS);
export const itemKindEnum = pgEnum("item_kind", ITEM_KINDS);
export const itemFunctionEnum = pgEnum("item_function", ITEM_FUNCTIONS);
export const currencyEnum = pgEnum("currency", CURRENCIES);
export const walletOwnerEnum = pgEnum("wallet_owner", WALLET_OWNERS);
export const ledgerReasonEnum = pgEnum("ledger_reason", LEDGER_REASONS);
export const rhythmEnum = pgEnum("rhythm", RHYTHMS);
export const focusEndReasonEnum = pgEnum("focus_end_reason", FOCUS_END_REASONS);
export const meetupKindEnum = pgEnum("meetup_kind", MEETUP_KINDS);
export const meetupVisibilityEnum = pgEnum("meetup_visibility", MEETUP_VISIBILITIES);
export const rsvpAnswerEnum = pgEnum("rsvp_answer", RSVP_ANSWERS);
export const streakKindEnum = pgEnum("streak_kind", STREAK_KINDS);
export const questScopeEnum = pgEnum("quest_scope", QUEST_SCOPES);
export const questKindEnum = pgEnum("quest_kind", QUEST_KINDS);
export const treeStateEnum = pgEnum("tree_state", TREE_STATES);
export const collabDocKindEnum = pgEnum("collab_doc_kind", COLLAB_DOC_KINDS);
export const fileSourceEnum = pgEnum("file_source", FILE_SOURCES);
export const chatChannelEnum = pgEnum("chat_channel", CHAT_CHANNELS);
export const postKindEnum = pgEnum("post_kind", POST_KINDS);
export const postAudienceEnum = pgEnum("post_audience", POST_AUDIENCES);
export const followTargetEnum = pgEnum("follow_target", FOLLOW_TARGETS);
export const commentTargetEnum = pgEnum("comment_target", COMMENT_TARGETS);
export const reportTargetEnum = pgEnum("report_target", REPORT_TARGETS);
export const reportReasonEnum = pgEnum("report_reason", REPORT_REASONS);
export const reportStateEnum = pgEnum("report_state", REPORT_STATES);
