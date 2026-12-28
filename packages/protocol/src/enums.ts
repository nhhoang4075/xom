/**
 * Giá trị enum dùng chung cho protocol (zod), database (pgEnum) và mọi ngôn ngữ khác.
 * Nguồn: spec/00-glossary.md. Thêm hoặc đổi giá trị: sửa glossary trước, cùng PR.
 * Chỉ khai báo mảng hằng; schema zod và pgEnum dựng từ các mảng này.
 */

/**
 * Hằng số: bốn hướng nhìn của avatar và đồ vật (`dir`).
 * Thứ tự mảng cũng là chỉ số hướng trong `avatars:delta` (down=0, left=1, right=2, up=3).
 */
export const DIRS = ["down", "left", "right", "up"] as const;

/**
 * Hằng số: mức hiển thị của một xóm (Visibility). Xem spec/02 và glossary §2.
 * - `public`: hiện ở Khám phá
 * - `unlisted`: có link mới vào
 * - `private`: chỉ người được mời
 */
export const SPACE_VISIBILITIES = ["public", "unlisted", "private"] as const;
export const JOIN_POLICIES = ["open", "approval"] as const;
export const JOIN_REQUEST_STATES = ["pending", "approved", "rejected", "cancelled"] as const;
/**
 * Hằng số: vai trò của thành viên trong xóm (Role).
 * - `owner`: chủ xóm
 * - `admin`: quản lý
 * - `member`: thành viên
 * - `guest`: khách
 */
export const ROLES = ["owner", "admin", "member", "guest"] as const;
/**
 * Hằng số: cài đặt lâu dài về ai được vào một zone (ZonePrivacy).
 * - `open`: thành viên nào cũng vào được
 * - `private`: chỉ người có trong `zone_access`
 */
export const ZONE_PRIVACIES = ["open", "private"] as const;
/**
 * Hằng số: chế độ âm thanh của zone (ZoneMode).
 * - `talk`: cả zone nghe nhau
 * - `quiet`: chỉ chat, không mic
 * - `stage`: chỉ người trên sân khấu nói
 */
export const ZONE_MODES = ["talk", "quiet", "stage"] as const;

export const ZONE_KINDS = ["meeting", "focus", "pantry", "garden", "event"] as const;

/**
 * Hằng số: trạng thái hiện diện của user (Presence.state).
 * - `online`: đang online
 * - `away`: không có thao tác hơn 10 phút
 * - `busy`: tự đặt, không làm phiền
 * - `offline`: mất kết nối (server tự đặt, client không được gửi)
 */
export const PRESENCE_STATES = ["online", "away", "busy", "offline"] as const;
/**
 * Hằng số: hoạt động kèm theo trạng thái hiện diện (Presence.activity).
 * - `focusing`: đang trong phiên tập trung
 * - `in_meetup`: đang dự sự kiện
 * - `sharing_screen`: đang chia sẻ màn hình
 */
export const ACTIVITIES = ["focusing", "in_meetup", "sharing_screen"] as const;

/**
 * Hằng số: các lớp ghép nên diện mạo avatar (LookLayer), theo thứ tự vẽ: `body`, `outfit`, `hair`. Mỗi lớp là một spritesheet chồng lên nhau.
 */
export const LOOK_LAYERS = ["body", "outfit", "hair"] as const;

/**
 * Hằng số: loại món trong catalog (Item.kind).
 * - `furniture`: đồ vật đặt trong xóm
 * - `wearable`: đồ avatar mặc
 */
export const ITEM_KINDS = ["furniture", "wearable"] as const;
/**
 * Hằng số: công dụng của món `furniture` (ItemFunction). Món không có công dụng là đồ trang trí.
 * - `whiteboard`: bảng trắng (Excalidraw)
 * - `note_board`: bảng ghi chú
 * - `calendar`: lịch sự kiện
 * - `cabinet`: tủ tài liệu chung của xóm
 * - `shelf`: kệ tài liệu riêng của một zone
 * - `radio`: radio phát nhạc chung
 * - `projector`: máy chiếu (PDF hoặc chia sẻ màn hình)
 * - `fame_board`: bảng danh vọng
 * - `recorder`: máy quay (ghi lại buổi họp)
 * - `mascot`: linh vật (mặc định là mèo)
 */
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

/**
 * Hằng số: loại tiền trong ví và sổ cái.
 * - `coin`: Xu, tiêu được, kiếm từ hoạt động
 * - `xp`: điểm kinh nghiệm, không tiêu được, quyết định cấp của user
 */
export const CURRENCIES = ["coin", "xp"] as const;
/**
 * Hằng số: chủ của một ví (Wallet.owner).
 * - `user`: ví cá nhân
 * - `space`: quỹ xóm
 */
export const WALLET_OWNERS = ["user", "space"] as const;
/**
 * Hằng số: các lý do được thưởng (RewardReason). Worker áp luật ở `packages/core/rules` rồi ghi sổ.
 * - `focus`: hoàn thành phiên tập trung
 * - `gathering`: tham gia tụ họp
 * - `thanks`: nhận lời cảm ơn
 * - `collab_contribution`: góp vào bảng trắng/ghi chú chung
 * - `file_shared`: chia sẻ tài liệu được người khác mở
 * - `meetup_hosted`: tổ chức sự kiện
 * - `meetup_on_time`: có mặt đúng giờ ở sự kiện
 * - `streak`: giữ chuỗi
 * - `quest`: hoàn thành nhiệm vụ
 */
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
/**
 * Hằng số: mọi lý do một dòng sổ cái (LedgerEntry) tồn tại: các lý do thưởng cộng thêm lý do không phải thưởng.
 * - `fund_share`: 20% thưởng của user chảy vào quỹ xóm
 * - `fund_contribution`: user góp Xu cá nhân vào quỹ
 * - `purchase`: trừ tiền khi mua (hoặc chuyển quỹ vào công trình)
 * - `refund`: hoàn tiền (lỗi sau khi trừ, huỷ công trình)
 * - `adjustment`: điều chỉnh tay, ví dụ khi phát hiện gian lận
 */
export const LEDGER_REASONS = [
  ...REWARD_REASONS,
  "fund_share",
  "fund_contribution",
  "purchase",
  "refund",
  "adjustment",
] as const;

/**
 * Hằng số: nhịp chia thời gian của phiên tập trung (Rhythm). UI hiện "25/5 (Pomodoro)".
 * - `free`: tự do, không chia nhịp
 * - `25_5`: 25 phút làm, 5 phút nghỉ
 * - `50_10`: 50 phút làm, 10 phút nghỉ
 */
export const RHYTHMS = ["free", "25_5", "50_10"] as const;
/**
 * Hằng số: vì sao một phiên tập trung kết thúc (`focus:ended.reason`). Quyết định cây trong vườn, xem spec/02 §4.8.
 * - `stopped`: user tự dừng
 * - `check_missed`: không trả lời hỏi thăm kịp
 * - `disconnected`: mất kết nối quá ân hạn
 * - `replaced`: user bắt đầu phiên khác (tab hoặc xóm khác)
 */
export const FOCUS_END_REASONS = ["stopped", "check_missed", "disconnected", "replaced"] as const;
/**
 * Hằng số: pha hiện tại của nhịp chung (ZoneRhythm.phase).
 * - `work`: đang làm
 * - `break`: đang nghỉ
 */
export const RHYTHM_PHASES = ["work", "break"] as const;

/**
 * Hằng số: loại sự kiện trên Lịch (MeetupKind).
 * - `meeting`: họp
 * - `work`: làm việc
 * - `fun`: giải trí
 * - `other`: khác
 */
export const MEETUP_KINDS = ["meeting", "work", "fun", "other"] as const;
/**
 * Hằng số: ai thấy một sự kiện.
 * - `members`: mọi thành viên xóm
 * - `invited`: chỉ người được mời
 */
export const MEETUP_VISIBILITIES = ["members", "invited"] as const;
/**
 * Hằng số: câu trả lời lời mời sự kiện (Rsvp).
 * - `yes`: tham gia
 * - `maybe`: có thể
 * - `no`: không
 */
export const RSVP_ANSWERS = ["yes", "maybe", "no"] as const;

/** Hằng số: phạm vi của nhiệm vụ (Quest.scope): `user` (cá nhân), `space` (cả xóm). */
export const QUEST_SCOPES = ["user", "space"] as const;
/**
 * Hằng số: loại nhiệm vụ (Quest.kind).
 * - `weekly`: nhiệm vụ tuần
 * - `build`: công trình của xóm, gom đủ mục để mở một khu
 */
export const QUEST_KINDS = ["weekly", "build"] as const;
/**
 * Hằng số: trạng thái cây trong vườn (Tree), xem spec/02 §4.8.
 * - `growing`: đang lớn trong lúc phiên chạy
 * - `grown`: đã lớn (phiên ≥ 25 phút)
 * - `wilted`: héo (dừng sớm hoặc lỡ hỏi thăm)
 */
export const TREE_STATES = ["growing", "grown", "wilted"] as const;

/** Hằng số: loại tài liệu cộng tác Yjs (CollabDoc.kind): `board` (bảng trắng Excalidraw), `note` (ghi chú Tiptap). */
export const COLLAB_DOC_KINDS = ["board", "note"] as const;
/**
 * Hằng số: file được tải lên từ đâu (File.source).
 * - `upload`: tải thẳng vào tủ hoặc kệ
 * - `chat`: đính kèm trong chat (vào thư mục "Từ chat")
 */
export const FILE_SOURCES = ["upload", "chat"] as const;
/**
 * Hằng số: các kênh chat (ChatChannel).
 * - `space`: cả xóm
 * - `zone`: người trong cùng phòng
 * - `dm`: tin riêng giữa hai người
 */
export const CHAT_CHANNELS = ["space", "zone", "dm"] as const;
/** Hằng số: loại bài đăng (Post.kind): `text` (bài thường), `recap` (tóm tắt tự sinh, người dùng sửa rồi mới đăng). */
export const POST_KINDS = ["text", "recap"] as const;
export const RECAP_SOURCE_KINDS = ["gathering", "meetup", "focus_session"] as const;
/**
 * Hằng số: ai xem được một bài (PostAudience), xem spec/02 §5.1.
 * - `members`: thành viên xóm (mặc định với bài trong xóm)
 * - `public`: mọi người (xóm `private` không được chọn)
 * - `followers`: người theo dõi (mặc định với bài cá nhân)
 * - `friends`: bạn bè
 * Bài trong xóm dùng `members`/`public`; bài cá nhân dùng `followers`/`friends`/`public`.
 */
export const POST_AUDIENCES = ["members", "public", "followers", "friends"] as const;
/** Hằng số: đối tượng có thể theo dõi (Follow.target_kind): `user` hoặc `space`. */
export const FOLLOW_TARGETS = ["user", "space"] as const;
/** Hằng số: nơi có thể bình luận (Comment): `post`, `meetup`, `file`. */
export const COMMENT_TARGETS = ["post", "meetup", "file"] as const;

/** Hằng số: mức zoom camera client báo cho world (`camera:view.zoomLevel`) để lọc avatar theo khung nhìn (LOD, giai đoạn 2): `near` (gần), `mid` (vừa), `far` (xa, avatar thành chấm). */
export const ZOOM_LEVELS = ["near", "mid", "far"] as const;

/**
 * Hằng số: kết quả một lượt xin vào zone (`zone:knock_answered.outcome`).
 * - `accepted`: người trong zone chấp nhận
 * - `declined`: bị từ chối
 * - `expired`: hết 60 giây không ai trả lời
 * - `cancelled`: người xin tự huỷ, hoặc khoá phòng mở nên lượt chờ bị huỷ
 */
export const KNOCK_OUTCOMES = ["accepted", "declined", "expired", "cancelled"] as const;

// ---------------------------------------------------------------------------
// thêm bởi protocol agent (spec/04-realtime.md, spec/05-api.md). Báo điều phối viên để đưa vào glossary.
// ---------------------------------------------------------------------------

/**
 * Hằng số: mã lỗi chung cho REST (`error.code`) và realtime (`message:rejected.code`). Xem spec/05 §3 và spec/04 §5.
 * - Chung: `bad_request`, `validation_failed` (sai schema), `unauthenticated`, `token_expired`, `forbidden` (thiếu quyền), `not_found`, `conflict`, `gone`, `payload_too_large`, `rate_limited`, `internal`, `unavailable`
 * - Idempotency: `idempotency_key_missing`, `idempotency_conflict`
 * - Xác thực/tài khoản: `human_check_failed`, `handle_taken`
 * - Kinh tế: `insufficient_funds` (không đủ Xu), `vote_required` (cần bình chọn), `cap_reached` (vượt trần ngày), `level_required` (chưa đủ cấp xóm)
 * - File/giới hạn: `quota_exceeded`, `file_too_large`, `file_type_not_allowed`, `slot_limit_reached`
 * - Realtime: `protocol_mismatch`, `not_joined`, `not_in_zone`, `zone_locked`, `zone_private`, `knock_pending`, `focus_active`, `focus_not_active`, `rhythm_active`, `rhythm_not_active`
 */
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

/**
 * Hằng số: lý do world đóng một connection (`connection:closing.reason`). Xem spec/04 §2.
 * - `normal`: rời chủ động (`space:leave`)
 * - `protocol_mismatch`: sai `PROTOCOL_VERSION`
 * - `unauthenticated`: token sai hoặc hết hạn
 * - `replaced`: cùng user mở tab khác vào cùng xóm
 * - `removed`: bị mời ra khỏi xóm
 * - `banned`: bị cấm khỏi xóm
 * - `space_deleted`: xóm bị xoá
 * - `server_restart`: world khởi động lại, nối lại sau `retryAfterMs`
 * - `idle_timeout`: 45 giây không nhận message nào
 * - `rate_limited`: gửi vượt tần suất nặng
 */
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

/**
 * Hằng số: vì sao world chặn avatar ở ranh giới zone (`zone:blocked.reason`).
 * - `locked`: zone đang khoá phòng
 * - `private`: zone riêng tư và user không có trong `zone_access`
 * - `reserved`: zone đang giữ chỗ cho một sự kiện riêng
 */
export const ZONE_BLOCK_REASONS = ["locked", "private", "reserved", "recording"] as const;
/**
 * Hằng số: avatar vào zone bằng cách nào (`zone:entered.via`, `zone.entered.via`).
 * - `walk`: đi vào bình thường
 * - `knock`: được chấp nhận sau khi xin vào
 * - `admin`: Owner/Admin vào thẳng zone đang khoá
 * - `meetup_guest`: khách được mời vào zone của sự kiện
 */
export const ZONE_ENTRY_KINDS = ["walk", "knock", "admin", "meetup_guest"] as const;
/**
 * Reasons a zone lock was released (`zone:unlocked.reason`).
 * - `manual`: someone unlocked it
 * - `emptied`: the last person left the zone
 * - `no_unlocker`: occupants remain, but none can unlock the zone
 */
export const ZONE_UNLOCK_REASONS = ["manual", "emptied", "no_unlocker"] as const;
/**
 * Hằng số: vì sao client phải rời media room (`media:revoked.reason`).
 * - `left_zone`: đã ra khỏi zone
 * - `removed`: bị mời ra
 * - `expired`: token hết hạn
 */
export const MEDIA_REVOKE_REASONS = ["left_zone", "removed", "expired"] as const;
/** Hằng số: kiểu thay đổi trên tủ/kệ tài liệu (`files:changed.change`): `added`, `removed`, `pinned`, `unpinned`, `restored`. */
export const FILE_CHANGES = ["added", "removed", "pinned", "unpinned", "restored"] as const;

/** Hằng số: cách đăng nhập (AuthIdentity.provider): `email` (link đăng nhập qua email), `google`. */
export const AUTH_PROVIDERS = ["email", "google"] as const;
/** Hằng số: nơi có thể thả cảm xúc (Reaction): `post` hoặc `comment`. */
export const REACTION_TARGETS = ["post", "comment"] as const;
/** Hằng số: loại kết quả tìm kiếm: `user`, `space`, `post`. */
export const SEARCH_KINDS = ["user", "space", "post"] as const;
/**
 * Hằng số: trạng thái một bình chọn (VoteState).
 * - `open`: đang mở
 * - `passed`: đạt
 * - `rejected`: bị bác
 * - `expired`: hết hạn
 * - `cancelled`: bị huỷ
 */
export const VOTE_STATES = ["open", "passed", "rejected", "expired", "cancelled"] as const;
/** Hằng số: trạng thái một khu (Area): `locked` (chưa mở, phủ hình công trường) hoặc `unlocked`. */
export const AREA_STATES = ["locked", "unlocked"] as const;
/**
 * Hằng số: trạng thái một nhiệm vụ: `active`, `completed`, `expired`.
 * Không có bước "nhận thưởng": worker tự trao thưởng hoặc mở khu khi nhiệm vụ đủ mục tiêu.
 */
export const QUEST_STATES = ["active", "completed", "expired"] as const;
/**
 * Hằng số: nguồn Xu khi góp công trình (BuildContribution.source).
 * - `self`: ví cá nhân
 * - `fund`: quỹ xóm (chỉ Owner/Admin)
 */
export const BUILD_SOURCES = ["self", "fund"] as const;

/**
 * Hằng số: các loại thông báo (Notification.kind), gửi qua chuông, push hoặc email.
 * - Xã hội: `followed`, `post_commented`, `post_reacted`, `comment_replied`, `thanks_received`
 * - Thưởng/tiến độ: `reward_granted`, `quest_completed`, `area_unlocked`, `streak_at_risk`
 * - Bình chọn: `vote_opened`, `vote_closed`
 * - Sự kiện: `meetup_invited`, `meetup_starting`, `meetup_commented`
 * - Xóm: `space_invited`, `member_joined`
 * - Khác: `recap_ready`, `focus_check` (hỏi thăm qua push), `chat_dm`, `report_resolved`
 * - Xin vào xóm: `join.requested`, `join.resolved`
 */
export const NOTIFICATION_KINDS = [
  "join.requested",
  "join.resolved",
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
  "knock",
  "mention",
  "weekly_digest",
] as const;
/** Hằng số: kênh gửi thông báo: `in_app` (chuông), `push` (Web Push), `email`. */
export const NOTIFICATION_CHANNELS = ["in_app", "push", "email"] as const;

/** Hằng số: loại đối tượng bị báo cáo (Report.target_kind), phục vụ kiểm duyệt. */
export const REPORT_TARGETS = [
  "file",
  "post",
  "comment",
  "chat_message",
  "user",
  "guestbook_entry",
  "space",
] as const;
/** Hằng số: lý do báo cáo vi phạm (Report.reason): `spam`, `harassment` (quấy rối), `inappropriate` (không phù hợp), `copyright` (bản quyền), `malware`, `other`. */
export const REPORT_REASONS = [
  "spam",
  "harassment",
  "inappropriate",
  "copyright",
  "malware",
  "other",
] as const;
/** Hằng số: trạng thái xử lý một báo cáo (ReportState): `open`, `resolved` (đã xử lý), `dismissed` (bác bỏ). */
export const REPORT_STATES = ["open", "resolved", "dismissed"] as const;

/** Hằng số: giao diện sáng/tối trong UserSettings: `system` (theo hệ điều hành), `light`, `dark`. */
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
/** Hằng số: ngôn ngữ giao diện trong UserSettings: `vi`, `en`. */
export const LOCALES = ["vi", "en"] as const;
export type Locale = (typeof LOCALES)[number];
/**
 * Hằng số: ai được nhắn tin riêng (dm) cho user (UserSettings).
 * - `everyone`: mọi người
 * - `shared_spaces`: người chung xóm
 * - `following`: người mình theo dõi
 * - `nobody`: không ai
 */
export const DM_AUDIENCES = ["everyone", "shared_spaces", "following", "nobody"] as const;
/**
 * Hằng số: ai thấy user đang online (UserSettings).
 * - `everyone`: mọi người
 * - `friends`: bạn bè (theo dõi lẫn nhau)
 * - `shared_spaces`: người chung xóm
 * - `nobody`: không ai
 */
export const PRESENCE_AUDIENCES = ["everyone", "friends", "shared_spaces", "nobody"] as const;

/** Hằng số: chất lượng video gửi đi (DeviceSettings.videoSend, chỉ lưu trong trình duyệt): `auto`, `saver` (tiết kiệm), `standard`, `high`. */
export const VIDEO_SEND_QUALITIES = ["auto", "saver", "standard", "high"] as const;
/** Hằng số: chất lượng video nhận về (DeviceSettings.videoReceive, chỉ lưu trong trình duyệt): `auto`, `data_saver` (tiết kiệm dữ liệu), `audio_only` (chỉ nghe). */
export const VIDEO_RECEIVE_QUALITIES = ["auto", "data_saver", "audio_only"] as const;
/** Hằng số: chế độ chia sẻ màn hình (DeviceSettings.screenShareMode): `text` hoặc `video` (tối ưu cho chữ hay cho chuyển động). */
export const SCREEN_SHARE_MODES = ["text", "video"] as const;

export const BACKGROUND_BLUR_LEVELS = ["off", "light", "strong"] as const;

export const CAMERA_BACKGROUND_IMAGES = ["bright_room", "sunset", "green_hills"] as const;

/** Hằng số: cạnh một ô bản đồ, 32 pixel (đổi giữa `Tile` và `Px`). Nguồn duy nhất; core và protocol import từ đây. */
export const TILE_PX = 32;

export const RECORDING_STATUSES = [
  "pending",
  "recording",
  "processing",
  "ready",
  "failed",
  "cancelled",
] as const;
export const RECORDING_LIVE_STATUSES = ["pending", "recording"] as const;
export const RECORDING_END_REASONS = [
  "stopped",
  "declined",
  "expired",
  "emptied",
  "time_limit",
  "failed",
  "limit_reached",
  "requester_left",
] as const;
export const RECORDING_LIST_STATUSES = ["processing", "ready", "failed"] as const;
export const EGRESS_OUTCOMES = ["complete", "failed", "limit_reached"] as const;
