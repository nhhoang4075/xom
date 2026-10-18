/**
 * Giá trị enum dùng chung cho protocol (zod), database (pgEnum) và mọi ngôn ngữ khác.
 * Nguồn: spec/00-glossary.md. Thêm hoặc đổi giá trị: sửa glossary trước, cùng PR.
 * Chỉ khai báo mảng hằng; schema zod và pgEnum dựng từ các mảng này.
 */

export const DIRS = ["down", "left", "right", "up"] as const;

export const SPACE_VISIBILITIES = ["public", "unlisted", "private"] as const;
export const ROLES = ["owner", "admin", "member", "guest"] as const;
export const ZONE_PRIVACIES = ["open", "private"] as const;
export const ZONE_MODES = ["talk", "quiet", "stage"] as const;

export const PRESENCE_STATES = ["online", "away", "busy", "offline"] as const;
export const ACTIVITIES = ["focusing", "in_meetup", "sharing_screen"] as const;

export const LOOK_LAYERS = ["body", "skin", "eyes", "hair", "top", "bottom", "shoes", "accessory"] as const;

export const ITEM_KINDS = ["furniture", "wearable"] as const;
export const ITEM_FUNCTIONS = [
  "whiteboard",
  "note_board",
  "calendar",
  "cabinet",
  "shelf",
  "radio",
  "projector",
  "fame_board",
  "recorder",
  "mascot",
] as const;

export const CURRENCIES = ["xu", "xp"] as const;
export const WALLET_OWNERS = ["user", "space"] as const;
export const REWARD_REASONS = [
  "focus",
  "gathering",
  "thanks",
  "collab_contribution",
  "file_shared",
  "meetup_hosted",
  "meetup_on_time",
  "streak",
  "quest",
] as const;
/** Mọi lý do một dòng sổ cái tồn tại: thưởng + các lý do không phải thưởng. */
export const LEDGER_REASONS = [
  ...REWARD_REASONS,
  "fund_share",
  "fund_contribution",
  "purchase",
  "refund",
  "adjustment",
] as const;

export const RHYTHMS = ["free", "25_5", "50_10"] as const;
export const FOCUS_END_REASONS = ["stopped", "check_missed", "disconnected", "replaced"] as const;
export const RHYTHM_PHASES = ["work", "break"] as const;

export const MEETUP_KINDS = ["meeting", "work", "fun", "other"] as const;
export const MEETUP_VISIBILITIES = ["members", "invited"] as const;
export const RSVP_ANSWERS = ["yes", "maybe", "no"] as const;

export const STREAK_KINDS = ["solo", "pair"] as const;
export const QUEST_SCOPES = ["user", "pair", "space"] as const;
export const QUEST_KINDS = ["weekly", "pair", "build"] as const;
export const TREE_STATES = ["growing", "grown", "wilted"] as const;

export const COLLAB_DOC_KINDS = ["board", "note"] as const;
export const FILE_SOURCES = ["upload", "chat"] as const;
export const CHAT_CHANNELS = ["space", "zone", "dm"] as const;
export const POST_KINDS = ["text", "recap"] as const;
/**
 * Ai xem được một bài. Bài trong xóm: `members` (mặc định) · `public` (xóm `private` không được chọn).
 * Bài cá nhân: `followers` (mặc định) · `friends` · `public`.
 */
export const POST_AUDIENCES = ["members", "public", "followers", "friends"] as const;
export const FOLLOW_TARGETS = ["user", "space"] as const;
export const COMMENT_TARGETS = ["post", "meetup", "file"] as const;

export const ZOOM_LEVELS = ["near", "mid", "far"] as const;

export const KNOCK_OUTCOMES = ["accepted", "declined", "expired", "cancelled"] as const;

// ---------------------------------------------------------------------------
// thêm bởi protocol agent (spec/04-realtime.md, spec/05-api.md). Báo điều phối viên để đưa vào glossary.
// ---------------------------------------------------------------------------

/** Mã lỗi chung cho REST (`error.code`) và realtime (`message:rejected.code`). */
export const ERROR_CODES = [
  "bad_request",
  "validation_failed",
  "unauthenticated",
  "token_expired",
  "forbidden",
  "not_found",
  "conflict",
  "gone",
  "payload_too_large",
  "rate_limited",
  "idempotency_key_missing",
  "idempotency_conflict",
  "human_check_failed",
  "insufficient_funds",
  "vote_required",
  "quota_exceeded",
  "file_too_large",
  "file_type_not_allowed",
  "slot_limit_reached",
  "level_required",
  "cap_reached",
  "handle_taken",
  "protocol_mismatch",
  "not_joined",
  "not_in_zone",
  "zone_locked",
  "zone_private",
  "knock_pending",
  "focus_active",
  "focus_not_active",
  "rhythm_active",
  "rhythm_not_active",
  "internal",
  "unavailable",
] as const;

/** Lý do server đóng một connection (`connection:closing.reason`). */
export const CLOSE_REASONS = [
  "normal",
  "protocol_mismatch",
  "unauthenticated",
  "replaced",
  "removed",
  "banned",
  "space_deleted",
  "server_restart",
  "idle_timeout",
  "rate_limited",
] as const;

/** Vì sao gateway chặn avatar ở ranh giới zone (`zone:blocked.reason`). `reserved`: zone đang giữ chỗ cho một sự kiện riêng. */
export const ZONE_BLOCK_REASONS = ["locked", "private", "reserved"] as const;
/** Avatar vào zone bằng cách nào (`zone:entered.via`). */
export const ZONE_ENTRY_KINDS = ["walk", "knock", "admin", "meetup_guest"] as const;
export const ZONE_UNLOCK_REASONS = ["manual", "emptied"] as const;
export const MEDIA_REVOKE_REASONS = ["left_zone", "mode_changed", "removed", "expired"] as const;
export const FILE_CHANGES = ["added", "removed", "pinned", "unpinned", "restored"] as const;

export const AUTH_PROVIDERS = ["email", "google"] as const;
export const REACTION_TARGETS = ["post", "comment"] as const;
export const SEARCH_KINDS = ["user", "space", "post"] as const;
export const VOTE_STATES = ["open", "passed", "rejected", "expired", "cancelled"] as const;
export const AREA_STATES = ["locked", "unlocked"] as const;
/** Không có bước "nhận thưởng": worker tự trao thưởng / mở khu khi nhiệm vụ đủ mục tiêu. */
export const QUEST_STATES = ["active", "completed", "expired"] as const;
export const BUILD_SOURCES = ["self", "fund"] as const;

export const NOTIFICATION_KINDS = [
  "followed",
  "post_commented",
  "post_reacted",
  "comment_replied",
  "thanks_received",
  "reward_granted",
  "quest_completed",
  "area_unlocked",
  "vote_opened",
  "vote_closed",
  "meetup_invited",
  "meetup_starting",
  "meetup_commented",
  "space_invited",
  "member_joined",
  "recap_ready",
  "streak_at_risk",
  "focus_check",
  "chat_dm",
  "report_resolved",
] as const;
export const NOTIFICATION_CHANNELS = ["in_app", "push", "email"] as const;

/** Moderation. */
export const REPORT_TARGETS = [
  "file",
  "post",
  "comment",
  "chat_message",
  "user",
  "guestbook_entry",
  "space",
] as const;
export const REPORT_REASONS = [
  "spam",
  "harassment",
  "inappropriate",
  "copyright",
  "malware",
  "other",
] as const;
export const REPORT_STATES = ["open", "resolved", "dismissed"] as const;

/** UserSettings. */
export const THEMES = ["system", "light", "dark"] as const;
export const LOCALES = ["vi", "en"] as const;
/** Ai được nhắn DM cho mình. */
export const DM_AUDIENCES = ["everyone", "shared_spaces", "following", "nobody"] as const;
/** Ai thấy mình online. */
export const PRESENCE_AUDIENCES = ["everyone", "shared_spaces", "nobody"] as const;

/** DeviceSettings (chỉ ở trình duyệt). */
export const VIDEO_SEND_QUALITIES = ["auto", "saver", "standard", "high"] as const;
export const VIDEO_RECEIVE_QUALITIES = ["auto", "data_saver", "audio_only"] as const;
export const SCREEN_SHARE_MODES = ["text", "video"] as const;
