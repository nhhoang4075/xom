# 05 · REST API

> Nguồn sự thật là code: `packages/protocol/src/rest/*` (DTO zod + danh sách endpoint). Bản máy đọc: `contracts/openapi.yaml` (OpenAPI 3.1), sinh bằng `bun run contracts`.
> apps/api (NestJS trên Bun) kiểm tra bằng chính các schema này qua hàm `contract(operationId)` (`apps/api/src/contract.ts`). Không dùng nestjs-zod hay `@nestjs/swagger`: `openapi.yaml` sinh từ `packages/protocol`, không sinh từ controller.
> Quyền chi tiết theo vai trò nằm ở `02-domain.md`; cột "Quyền tối thiểu" dưới đây là mức tối thiểu hợp lý, đánh dấu "(theo 02-domain)" khi phụ thuộc luật ở đó. Số có "(đề xuất)" là mặc định.

## 1. Quy ước chung

| Mục | Quy ước |
|---|---|
| Base | `https://api.xom.app/v1` (local `http://localhost:3001/v1`). Ngoại lệ: `/.well-known/jwks.json` |
| Định dạng | JSON UTF-8, khoá `camelCase` giống TS. Không trả trường `undefined`; trường không có giá trị là `null` |
| Path | Danh từ số nhiều, `kebab-case`, tối đa 2 tham số ID trong path (`/spaces/:spaceId/zones/:zoneId`). Tài nguyên có ID toàn cục thì đi thẳng (`/files/:fileId`, `/meetups/:meetupId`) |
| ID | UUIDv7 dạng chuỗi; `itemKey`, `templateKey` là khoá tĩnh `snake_case`; `areaKey`, `mapKey` theo Tiled (`kebab-case`) |
| Thời gian | ISO 8601 UTC (`2026-10-17T08:30:00.000Z`). "Ngày" (trần, chuỗi, thống kê) tính theo múi giờ của user hoặc của xóm (02 §6.5), dạng `YYYY-MM-DD` |
| Method | `GET` đọc; `POST` tạo hoặc hành động; `PATCH` sửa một phần; `PUT` thay toàn bộ hoặc đặt trạng thái idempotent (`/reactions`, `/meetups/:id/rsvp`, `/votes/:id/ballot`); `DELETE` xoá |
| Mã thành công | 200 (có body), 201 (tạo mới), 202 (đã nhận, xử lý sau hoặc cần bình chọn), 204 (không body), 302 (OAuth) |
| Kiểm tra đầu vào | `contract(operationId).params/query/body(...)` với đúng schema của endpoint trong `packages/protocol`; sai thì 400 `validation_failed` kèm `issues`. Trường lạ bị bỏ qua. Response cũng đi qua `contract(...).response(...)` trước khi trả về |
| CORS | Chỉ `https://xom.app` và môi trường staging; `credentials: true` cho cookie RefreshToken |

## 2. Xác thực

| Thành phần | Quy ước |
|---|---|
| Đăng nhập | Email magic link (`POST /auth/email/start` → link trong email → `POST /auth/email/verify`) hoặc Google OAuth (`/auth/google/start` → `/auth/google/callback`). Không có mật khẩu (port `IdentityProvider`) |
| Chống bot | `humanCheckToken` (Turnstile) bắt buộc ở `email/start` |
| AccessToken | JWT ký **EdDSA (Ed25519)**, sống **15 phút** (`ACCESS_TOKEN_TTL_SECONDS`). Header `Authorization: Bearer <token>`. Claim: `sub` (userId), `iat`, `exp`, `iss: "https://api.xom.app"`, `aud: "xom"`, `kid` ở header. Không chứa vai trò trong space (vai trò đọc từ DB/cache mỗi request) |
| RefreshToken | Chuỗi ngẫu nhiên, lưu băm ở `refresh_tokens`, gửi trong cookie `xom_rt` (`httpOnly; Secure; SameSite=Lax; Path=/v1/auth`), sống 30 ngày (đề xuất). **Xoay vòng** mỗi lần `POST /auth/refresh`; dùng lại token đã xoay **trong 30 giây** (ân hạn, cấu hình được) → trả lại đúng token kế tiếp đã cấp (token kế tiếp = HMAC-SHA256 của token cũ bằng khoá riêng của server, nên tính lại được mà DB vẫn chỉ lưu băm); quá 30 giây → thu hồi cả chuỗi (xem `_decisions.md`) |
| JWKS | `GET /.well-known/jwks.json` trả public key (`kty: OKP, crv: Ed25519, alg: EdDSA`). Service ngôn ngữ khác (Go/Python), apps/world và apps/collab tự kiểm tra AccessToken bằng JWKS, cache 1 giờ, xoay khoá bằng `kid` |
| WebSocket | `POST /connection-tokens {spaceId}` → `connectionToken` dùng một lần, 30 giây (xem `04-realtime.md` §2) |
| Collab | Hocuspocus nhận AccessToken trong `token` của provider; kiểm tra bằng JWKS + quyền space |
| Chống CSRF | Endpoint nhận cookie `xom_rt` (`/auth/refresh`, `/auth/logout`) bắt buộc header `Origin` nằm trong danh sách cho phép (web của đúng môi trường), sai thì 403 `forbidden`. Cần cả khi đã có `SameSite=Lax` vì `staging.xom.app` và `xom.app` cùng site. Endpoint Bearer không cần kiểm vì trình duyệt không tự gửi Bearer |
| Mức xác thực trong bảng | **công khai**: không cần; **tuỳ chọn**: có token thì cá nhân hoá; **Bearer**: bắt buộc AccessToken; **cookie**: bắt buộc cookie RefreshToken; **chữ ký**: webhook LiveKit |

## 3. Lỗi

Mọi lỗi trả `ErrorBody`:

```json
{ "error": { "code": "insufficient_funds", "message": "Quỹ xóm không đủ 600 Xu.", "details": { "balance": 420 }, "requestId": "01J…", "retryAfterMs": 0 } }
```

`code` thuộc `ERROR_CODES` (`packages/protocol/src/enums.ts`), dùng chung với realtime. `message` là câu tiếng Việt hiện được ngay; client nên dịch theo `code`. Lỗi lạ: 500 `internal`, không lộ chi tiết (log đầy đủ ở server + Sentry, kèm `requestId`).

| HTTP | `code` |
|---|---|
| 400 | `bad_request`, `validation_failed` (`details.issues` theo trường), `idempotency_key_missing`, `human_check_failed` |
| 401 | `unauthenticated`, `token_expired` (client gọi `/auth/refresh` rồi thử lại một lần) |
| 403 | `forbidden`, `level_required` |
| 404 | `not_found` (cũng dùng khi không có quyền xem tài nguyên riêng tư, để không lộ sự tồn tại) |
| 409 | `conflict` (gồm `revision` lệch khi PATCH cài đặt), `idempotency_conflict`, `handle_taken`, `insufficient_funds`, `slot_limit_reached`, `quota_exceeded`, `cap_reached` |
| 410 | `gone` (lời mời hết hạn, link đã xoay) |
| 413 / 415 | `file_too_large` / `file_type_not_allowed`, `payload_too_large` |
| 429 | `rate_limited` + header `Retry-After` (giây) và `retryAfterMs` |
| 500 / 503 | `internal` / `unavailable` |

## 4. Phân trang cursor

| Mục | Quy ước |
|---|---|
| Query | `?cursor=<chuỗi mờ>&limit=20` (`limit` 1–100, mặc định 20) |
| Response | `{ "items": [...], "nextCursor": "…" \| null }`; `null` là hết |
| Cursor | Base64url của `(sortKey, id)` cuối trang, server ký HMAC để client không sửa được (đề xuất). Không dùng `offset`/số trang |
| Thứ tự | Mặc định mới trước (`createdAt desc, id desc`); bình luận và tin chat zone/space lấy cũ trước khi hiện, nhưng API vẫn trả mới trước để cuộn ngược. Ngoại lệ: danh sách thành viên xóm trả **cũ trước** (`joinedAt asc, userId asc`): đó là bảng tên, người lập xóm và người vào sớm đứng đầu |
| Danh sách nhỏ, cố định | Trả `{ "items": [...] }` không có cursor (templates, zones, items, quests…) |

## 5. Idempotency-Key

| Mục | Quy ước |
|---|---|
| Bắt buộc với | Mọi endpoint tiêu Xu hoặc tạo thứ khó hoàn tác: `POST /spaces`, `/spaces/:spaceId/purchases`, `/me/purchases`, `/space-items/:spaceItemId/upgrades`, `/spaces/:spaceId/fund/contributions`, `/quests/:questId/contributions`, `/spaces/:spaceId/meetups` (cột "Ghi chú" có **Idempotency-Key**) |
| Giá trị | UUID do client sinh **một lần cho mỗi ý định** (giữ nguyên khi thử lại), 8–64 ký tự |
| Lưu | Postgres: `ledger_entries.idempotency_key` UNIQUE cho thao tác Xu; bảng `idempotency_keys` (06 §2) UNIQUE `(user_id, key)` giữ response 24 giờ cho thao tác khác. Dòng được INSERT **trước** khi chạy thao tác và ghi kết quả trong cùng transaction, nên hai request song song cùng key không chạy thao tác hai lần: request sau chờ khoá rồi phát lại response đã lưu |
| Cùng key, endpoint khác | 409 `idempotency_conflict` (key gắn với `operationId`) |
| Gửi lại cùng key, cùng body | Trả lại đúng response cũ (cùng mã HTTP) |
| Cùng key, body khác | 409 `idempotency_conflict` |
| Thiếu key | 400 `idempotency_key_missing` |

## 6. Rate limit

| Nhóm | Giới hạn (đề xuất) |
|---|---|
| Mặc định, đã đăng nhập | 120 request/phút/user |
| Mặc định, chưa đăng nhập | 60 request/phút/IP |
| Auth | Theo từng endpoint (bảng §8), chặt hơn |
| Ghi nội dung | Theo cột "Ghi chú" (post, comment, file, report…) |

Luật riêng của từng endpoint nằm trong contract dưới dạng dữ liệu có cấu trúc `rateLimit: [{ limit, window, scope }]` (`window` là `minute`/`hour`/`day`; `scope` là `user`/`ip`/`email`/`token`/`user_in_space`); nhiều luật thì áp tất cả. Không dùng chuỗi tự do để mô tả luật, vì máy phải đọc được. Đếm bằng Redis `ratelimit:{scope}:{id}:{window}`. Adapter bộ nhớ chỉ dùng cho local và test. IP người dùng lấy theo cấu hình proxy (qua Cloudflare thì đọc `CF-Connecting-IP`, chỉ khi request thật sự đi qua Cloudflare); kiểm trên staging trước khi bật. Mọi response có `RateLimit-Policy` và `RateLimit` theo draft-ietf-httpapi-ratelimit-headers bản -11 (Structured Fields, RFC 9651): `RateLimit-Policy` liệt kê luật đang áp (`q` hạn mức, `w` cửa sổ tính bằng giây), `RateLimit` báo tình trạng của từng luật (`r` còn lại, `t` số giây của cửa sổ hiệu lực), cùng tên luật. Ví dụ `RateLimit-Policy: "user";q=120;w=60` và `RateLimit: "user";r=87;t=34`; nhiều luật thì cách nhau bằng dấu phẩy. Không dùng `RateLimit-Limit`/`-Remaining`/`-Reset` của các bản nháp cũ. Vượt: 429 + `Retry-After` (giây).

## 7. Cài đặt người dùng (3 tầng)

| Tầng | Ở đâu | API | Schema |
|---|---|---|---|
| Cài đặt tài khoản | `user_settings` | `GET/PATCH /me/settings` | `UserSettings`, `UpdateUserSettingsRequest` |
| Cài đặt trong xóm | `space_members.settings` (jsonb) | `GET/PATCH /spaces/:spaceId/members/me/settings` | `MemberSettings`, `UpdateMemberSettingsRequest` |
| Cài đặt thiết bị | `localStorage["xom:device-settings"]` | **không có API** | `DeviceSettings`, `DEFAULT_DEVICE_SETTINGS` (web đọc bằng `DeviceSettings.catch(DEFAULT_DEVICE_SETTINGS).parse(...)`) |

| Quy tắc | Chi tiết |
|---|---|
| GET | Luôn trả bản **đầy đủ** đã trộn mặc định; DB chỉ lưu phần người dùng đã đổi |
| PATCH | Gửi một phần, server **deep merge** (ví dụ `{ "notifications": { "chat_dm": { "email": false } } }`). Trả bản đầy đủ mới |
| `version` | Phiên bản schema cài đặt (hiện 1). Thêm trường mới luôn kèm mặc định nên dữ liệu cũ vẫn đọc được; đổi nghĩa trường thì tăng `version` và server tự chuyển khi đọc |
| `revision` | Số tăng mỗi lần lưu. PATCH có `revision` mà lệch bản hiện tại → 409 `conflict`, `details.current` là bản mới nhất (tránh hai tab ghi đè nhau). Không gửi `revision` = ghi đè các trường gửi lên |
| `UserSettings` | `theme` (`system`/`light`/`dark`), `locale` (`vi`/`en`), `timeZone` (IANA), `notifications` (mỗi `NOTIFICATION_KINDS` × kênh `in_app`/`push`/`email`), `privacy` (`dmFrom`, `presenceVisibleTo`, `showFocusing`), `focus` (`defaultRhythm`, `checkViaPush`, `unmuteOnBreak`), `display` (`showChatBubbles`, `showNamesAtMidZoom`), `reducedMotion` |
| `MemberSettings` | `muteSpace` (tắt thông báo xóm), `muteSpaceChat` (tắt thông báo chat space), `pinned` (ghim xóm) |
| `DeviceSettings` | camera/mic/loa đang chọn, `mirrorSelf`, `backgroundBlur`, `videoSend` (`auto`/`saver`/`standard`/`high`), `videoReceive` (`auto`/`data_saver`/`audio_only`), `screenShareMode` (`text`/`video`), `volume`, `lastZoomLevel`, `panels` |

## 8. Danh sách endpoint

Path dưới `/v1` trừ khi ghi khác. Cột Request/Response là tên schema trong `contracts/openapi.yaml` (`components/schemas`); `query` là tham số query (xem OpenAPI). Danh sách trả trang dùng `page(X)` = `{items: X[], nextCursor}`.

#### auth

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| POST | `/auth/email/start` | công khai | ai cũng gọi được | `EmailStartRequest` | — | Gửi link đăng nhập (magic link) qua email. 202; 5/giờ/email, cách nhau ít nhất 60 giây (vượt vẫn 202, không gửi thư); tối đa 50 email khác nhau/giờ/IP (đề xuất, chưa làm, #36); Kiểm tra Turnstile (HumanCheck). Luôn trả 202 kể cả email chưa có tài khoản. |
| POST | `/auth/email/verify` | công khai | ai cũng gọi được | `EmailVerifyRequest` | `EmailLoginResult` | Đổi token trong link email lấy AccessToken; trả kèm `redirectPath` (trang cần quay về, đã lọc). 10/phút/IP; Token dùng một lần, sống 15 phút (đề xuất). Đặt cookie RefreshToken. |
| GET | `/auth/google/start` | công khai | ai cũng gọi được | query | — | Chuyển hướng sang Google OAuth. 302 |
| GET | `/auth/google/callback` | công khai | Google | query | — | Google gọi lại; đặt cookie rồi chuyển về web. 302 |
| POST | `/auth/refresh` | cookie | có RefreshToken hợp lệ | — | `AuthResult` | Cấp AccessToken mới từ cookie RefreshToken (xoay vòng). 30/phút/IP; RefreshToken xoay vòng mỗi lần; dùng lại token cũ trong 30 giây thì trả lại token kế tiếp, quá 30 giây thì thu hồi cả chuỗi. |
| POST | `/auth/logout` | cookie | có RefreshToken | — | — | Thu hồi RefreshToken hiện tại, xoá cookie. 204 |
| GET | `/.well-known/jwks.json` | công khai | ai cũng gọi được | — | `Jwks` | Public key EdDSA kiểm tra AccessToken. Không có tiền tố /v1. Cache 1 giờ. |
| POST | `/connection-tokens` | Bearer | member/guest của space (theo 02-domain) | `ConnectionTokenRequest` | `ConnectionTokenResponse` | Xin token một lần để mở WebSocket tới world. 201; 20/phút/user |

#### me

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/me` | Bearer | chính mình | — | `Me` | Thông tin tài khoản của tôi |
| PATCH | `/me` | Bearer | chính mình | `UpdateMeRequest` | `Me` | Sửa handle, tên hiển thị, bio, ảnh đại diện. 409 handle_taken nếu trùng handle. |
| DELETE | `/me` | Bearer | chính mình | — | — | Xoá tài khoản (xoá mềm 30 ngày, đề xuất). 204 |
| PUT | `/me/look` | Bearer | chính mình; món wearable phải có trong user_items hoặc miễn phí | `UpdateLookRequest` | `Me` | Đổi diện mạo. Phát look.changed → world gửi avatar:look_changed. |
| POST | `/me/photo-uploads` | Bearer | chính mình | `PhotoUploadRequest` | `PhotoUploadResponse` | Xin URL tải ảnh đại diện lên R2. 201; Sau khi PUT xong, gọi PATCH /me với photoKey. |
| GET | `/me/settings` | Bearer | chính mình | — | `UserSettings` | Cài đặt tài khoản (đã trộn mặc định) |
| PATCH | `/me/settings` | Bearer | chính mình | `UpdateUserSettingsRequest` | `UserSettings` | Sửa một phần cài đặt tài khoản. Deep merge. revision lệch → 409 conflict kèm bản hiện tại trong details. |
| GET | `/me/items` | Bearer | chính mình | — | `ListMyItemsResponse` | Đồ của tôi (wearable đã sở hữu) |

#### users

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/users/:handle` | tuỳ chọn | ai cũng xem được | — | `Profile` | Hồ sơ công khai theo handle |
| GET | `/users/:userId/followers` | tuỳ chọn | ai cũng xem được | query | `ListFollowersResponse` | Người theo dõi user |
| GET | `/users/:userId/following` | tuỳ chọn | ai cũng xem được | query | `ListFollowingResponse` | User đang theo dõi ai/space nào; mỗi mục có `handle` khi `targetKind = user` (để dựng link `/u/:handle`), `null` khi là space |
| POST | `/follows` | Bearer | đã đăng nhập; space phải public/unlisted hoặc là thành viên | `FollowRequest` | — | Theo dõi user hoặc space. 204; Gọi lại khi đã theo dõi: vẫn 204. |
| DELETE | `/follows` | Bearer | đã đăng nhập | query | — | Bỏ theo dõi. 204 |

#### files

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| POST | `/spaces/:spaceId/files` | Bearer | member; kệ: vào được zone (theo 02-domain) | `CreateFileRequest` | `CreateFileResponse` | Xin URL PUT ký sẵn để tải file lên R2 (5 phút). 201; 30/giờ/user; 413 file_too_large, 415 file_type_not_allowed, 409 quota_exceeded. |
| POST | `/files/:fileId/complete` | Bearer | người tải lên | — | `File` | Báo đã tải lên xong; server kiểm tra kích thước thật và magic bytes. Phát file.added → files:changed. |
| GET | `/spaces/:spaceId/files` | Bearer | member/guest; kệ: vào được zone (theo 02-domain) | query | `ListSpaceFilesResponse` | File trong tủ (zoneId trống) hoặc kệ của zone |
| GET | `/spaces/:spaceId/file-quota` | Bearer | member (theo 02-domain) | query | `FileQuota` | Dung lượng đã dùng |
| GET | `/files/:fileId` | Bearer | xem được tủ/kệ chứa file | — | `File` | Thông tin file |
| GET | `/files/:fileId/download` | Bearer | xem được tủ/kệ chứa file | — | `DownloadUrl` | URL tải xuống ký ngắn hạn. Ghi file_opens, phát file.opened. |
| PUT | `/files/:fileId/pin` | Bearer | người trong zone; owner/admin (theo 02-domain) | — | `File` | Ghim file lên tường zone (kệ cấp 2+, tối đa 3) |
| DELETE | `/files/:fileId/pin` | Bearer | như ghim | — | `File` | Bỏ ghim |
| DELETE | `/files/:fileId` | Bearer | người tải lên hoặc owner/admin (theo 02-domain) | — | — | Xoá file (xoá mềm 30 ngày). 204 |

#### chat

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/chat-messages` | Bearer | member/guest; zone private: có quyền vào zone (theo 02-domain) | query | `ListSpaceChatResponse` | Lịch sử chat kênh space hoặc zone, mới trước |
| GET | `/me/dm-threads` | Bearer | chính mình | query | `ListDmThreadsResponse` | Các cuộc trò chuyện riêng |
| GET | `/me/dm-threads/:userId` | Bearer | một trong hai người | query | `ListDmMessagesResponse` | Tin riêng với một người, mới trước |
| DELETE | `/chat-messages/:chatMessageId` | Bearer | người gửi hoặc owner/admin (theo 02-domain) | — | — | Xoá tin (người gửi hoặc owner/admin). 204; World gửi chat:removed. |

#### collab

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/collab-docs` | Bearer | member/guest (theo 02-domain) | query | `ListCollabDocsResponse` | Bảng trắng và ghi chú của space |
| POST | `/spaces/:spaceId/collab-docs` | Bearer | member (theo 02-domain) | `CreateCollabDocRequest` | `CollabDoc` | Tạo ghi chú/bảng trắng. 201; Nội dung đồng bộ qua apps/collab (Hocuspocus), xác thực bằng AccessToken. |

#### meetups

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/meetups` | Bearer | member/guest (sự kiện invited: người được mời) (theo 02-domain) | query | `ListMeetupsResponse` | Sự kiện trong khoảng thời gian (đã bung lặp lại) |
| POST | `/spaces/:spaceId/meetups` | Bearer | member (giữ chỗ zone: owner/admin, theo 02-domain) | `CreateMeetupRequest` | `Meetup` | Tạo sự kiện. **Idempotency-Key**; 201 |
| GET | `/meetups/:meetupId` | Bearer | member/guest (theo 02-domain) | — | `Meetup` | Một sự kiện |
| PATCH | `/meetups/:meetupId` | Bearer | host hoặc owner/admin (theo 02-domain) | `UpdateMeetupRequest` | `Meetup` | Sửa sự kiện |
| DELETE | `/meetups/:meetupId` | Bearer | host hoặc owner/admin (theo 02-domain) | — | — | Huỷ sự kiện. 204 |
| PUT | `/meetups/:meetupId/rsvp` | Bearer | member/guest (theo 02-domain) | `RsvpRequest` | `Meetup` | Trả lời tham gia / có thể / không |
| GET | `/meetups/:meetupId/rsvps` | Bearer | member/guest (theo 02-domain) | — | `ListRsvpsResponse` | Ai trả lời gì |
| GET | `/meetups/:meetupId/attendance` | Bearer | member (theo 02-domain) | — | `ListAttendanceResponse` | Danh sách có mặt thật (từ zone_visits) |
| GET | `/me/calendar-feed` | Bearer | chính mình | — | `CalendarFeed` | Link .ics của tôi |
| POST | `/me/calendar-feed/rotate` | Bearer | chính mình | — | `CalendarFeed` | Đổi link .ics (link cũ hết hiệu lực) |
| GET | `/calendar-feeds/:feedToken` | công khai | có token bí mật trong link | — | `text/calendar` | Nội dung .ics cho Google/Apple Calendar. 60/giờ/token |

#### activity

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/me/focus-sessions` | Bearer | chính mình | query | `ListMyFocusSessionsResponse` | Lịch sử phiên tập trung |
| GET | `/me/focus-stats` | Bearer | chính mình | query | `FocusStats` | Số phút tập trung theo ngày |
| POST | `/me/focus-confirmations` | Bearer | chủ phiên | `FocusConfirmRequest` | — | Trả lời hỏi thăm từ thông báo đẩy. 204; api phát focus.confirmed; world (chủ focus_sessions) áp vào phiên. |
| GET | `/me/streaks` | Bearer | chính mình | — | `ListMyStreaksResponse` | Chuỗi của tôi |
| GET | `/spaces/:spaceId/trees` | Bearer | member/guest (theo 02-domain) | query | `ListTreesResponse` | Vườn của space |
| GET | `/spaces/:spaceId/guestbook-entries` | tuỳ chọn | space public | query | `ListGuestbookResponse` | Sổ lưu bút |
| POST | `/spaces/:spaceId/guestbook-entries` | Bearer | đã đăng nhập; space public | `CreateGuestbookEntryRequest` | `GuestbookEntry` | Để lại lời nhắn. 201; 1/ngày/space/user (đề xuất) |
| DELETE | `/guestbook-entries/:guestbookEntryId` | Bearer | tác giả hoặc owner/admin (theo 02-domain) | — | — | Xoá lời nhắn. 204 |

#### media

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| POST | `/spaces/:spaceId/media-tokens` | Bearer | member/guest; zone-*: đang ở trong zone theo world (theo 02-domain) | `MediaTokenRequest` | `MediaGrant` | Ký MediaToken (dự phòng; bình thường world gửi media:granted). 201; 30/phút/user |
| POST | `/webhooks/livekit` | chữ ký | chữ ký LiveKit | `LivekitWebhookBody` | — | Webhook LiveKit (participant, egress). 204 |

#### ops

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/health` | công khai | ai cũng gọi được | — | `HealthResponse` | Kiểm tra sống |

#### social

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/feed` | Bearer | đã đăng nhập | query | `GetFeedResponse` | Bảng tin: bài từ user/space đang theo dõi, mới trước |
| POST | `/posts` | Bearer | đã đăng nhập; spaceId thì phải là member (theo 02-domain) | `CreatePostRequest` | `Post` | Đăng bài. 201; 10/giờ/user (đề xuất). Kèm `recapSource` thì đăng thành recap: phải có mặt ở nguồn; nguồn đã có bài recap thì 409 `conflict` kèm `postId` |
| GET | `/posts/:postId` | tuỳ chọn | theo `audience` của bài (02-domain §5.1) | — | `Post` | Xem một bài |
| PATCH | `/posts/:postId` | Bearer | tác giả | `UpdatePostRequest` | `Post` | Sửa bài |
| DELETE | `/posts/:postId` | Bearer | tác giả hoặc owner/admin của space (theo 02-domain) | — | — | Xoá bài. 204 |
| GET | `/users/:userId/posts` | tuỳ chọn | ai cũng gọi được; chỉ trả bài người xem đọc được (02-domain §5.1) | query | `ListUserPostsResponse` | Bài của một user |
| GET | `/spaces/:spaceId/posts` | tuỳ chọn | thành viên: mọi bài; người ngoài: chỉ bài `public` của xóm không `private` | query | `ListSpacePostsResponse` | Bài trong một space |
| GET | `/me/recaps` | Bearer | chính mình | query | `ListMyRecapDraftsResponse` | Bản nháp recap chờ tôi đăng (nguồn tôi có mặt, chưa ai đăng, trong 7 ngày gần nhất) |
| GET | `/recap-drafts/:sourceKind/:sourceId` | Bearer | người có mặt ở nguồn đó | — | `RecapDraft` | Dựng bản nháp recap của một nguồn (không lưu) |
| GET | `/comments` | tuỳ chọn | theo quyền xem đối tượng | query | `ListCommentsResponse` | Bình luận của một post, meetup hoặc file (cũ trước) |
| POST | `/comments` | Bearer | xem được đối tượng (meetup/file: member) (theo 02-domain) | `CreateCommentRequest` | `Comment` | Bình luận. 201; 30/giờ/user (đề xuất) |
| DELETE | `/comments/:commentId` | Bearer | tác giả, chủ đối tượng hoặc owner/admin (theo 02-domain) | — | — | Xoá bình luận. 204 |
| PUT | `/reactions` | Bearer | xem được đối tượng | `ReactionRequest` | — | Thả cảm xúc (idempotent). 204 |
| DELETE | `/reactions` | Bearer | chính mình | query | — | Gỡ cảm xúc. 204 |
| GET | `/notifications` | Bearer | chính mình | query | `ListNotificationsResponse` | Thông báo của tôi, mới trước |
| GET | `/notifications/unread-count` | Bearer | chính mình | — | `CountUnreadNotificationsResponse` | Số thông báo chưa đọc |
| POST | `/notifications/read` | Bearer | chính mình | `MarkNotificationsReadRequest` | — | Đánh dấu đã đọc. 204 |
| POST | `/push-subscriptions` | Bearer | chính mình | `PushSubscriptionRequest` | — | Đăng ký Web Push cho trình duyệt này. 204 |
| DELETE | `/push-subscriptions` | Bearer | chính mình | query | — | Huỷ Web Push. 204 |
| GET | `/search` | tuỳ chọn | ai cũng gọi được; kết quả lọc theo quyền | query | `SearchResponse` | Tìm user, space công khai, bài. 30/phút/user |

#### moderation

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| POST | `/reports` | Bearer | xem được đối tượng | `CreateReportRequest` | `Report` | Báo cáo file, bài, bình luận, tin nhắn, user, sổ lưu bút, space. 201; 10/giờ/user |
| GET | `/spaces/:spaceId/reports` | Bearer | owner/admin (theo 02-domain) | query | `ListSpaceReportsResponse` | Báo cáo trong space chờ xử lý |
| PATCH | `/reports/:reportId` | Bearer | owner/admin của space chứa đối tượng (theo 02-domain) | `ResolveReportRequest` | `Report` | Xử lý báo cáo (gỡ nội dung hoặc bỏ qua) |

#### spaces

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/templates` | công khai | ai cũng xem được | — | `ListTemplatesResponse` | Mẫu xóm để tạo space. `maxMembers` = tổng số thành viên tối đa (50, đề xuất); `previewKey` = ảnh tĩnh `templates/{templateKey}.webp` của web (ảnh tạm đến khi có đồ hoạ) |
| GET | `/spaces` | tuỳ chọn | ai cũng gọi được (chỉ trả public; slug thì cả unlisted) | query | `ListSpacesResponse` | Khám phá space public, hoặc tra theo slug |
| GET | `/me/spaces` | Bearer | chính mình | — | `ListMySpacesResponse` | Space tôi là thành viên (ghim lên đầu) |
| POST | `/spaces` | Bearer | đã đăng nhập; tối đa 5 space làm owner (đề xuất) (theo 02-domain) | `CreateSpaceRequest` | `Space` | Tạo space từ mẫu xóm. **Idempotency-Key**; 201; 5/ngày/user |
| GET | `/spaces/:spaceId` | tuỳ chọn | public/unlisted: ai cũng xem; private: member (theo 02-domain) | — | `Space` | Thông tin space |
| PATCH | `/spaces/:spaceId` | Bearer | owner/admin (theo 02-domain) | `UpdateSpaceRequest` | `Space` | Sửa tên, mô tả, visibility, slug (slug cần cấp xóm 3), `joinPolicy`, `timezone` (chỉ owner; tối đa 1 lần/ngày, hiệu lực từ 00:00 kế tiếp, đổi quá giới hạn → 409 `quota_exceeded`) |
| DELETE | `/spaces/:spaceId` | Bearer | owner (theo 02-domain) | — | — | Xoá space. 204 |
| GET | `/spaces/:spaceId/world` | Bearer | member/guest (theo 02-domain) | — | `World` | Bản đồ, zone, area, đồ vật để tải trước |
| GET | `/spaces/:spaceId/stats` | Bearer | owner/admin (theo 02-domain) | query | `SpaceStats` | Thống kê hoạt động |

#### members

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/members` | Bearer | member (theo 02-domain) | query | `ListMembersResponse` | Thành viên |
| POST | `/spaces/:spaceId/members` | Bearer | space public | — | `Member` | Tự vào space `public`/`unlisted` có `joinPolicy = open` (thành member). 201. Xóm `approval`: 403, người xin dùng `createJoinRequest` (`POST /spaces/:spaceId/join-requests`, 02 §2.3; các thao tác `JoinRequest` còn lại do PR contract của #124 thêm vào bảng này) |
| PATCH | `/spaces/:spaceId/members/:userId` | Bearer | owner; admin đổi được member/guest (theo 02-domain) | `UpdateMemberRequest` | `Member` | Đổi vai trò |
| DELETE | `/spaces/:spaceId/members/:userId` | Bearer | chính mình; owner/admin với người có vai trò thấp hơn | — | — | Rời space (userId = me) hoặc mời ra. 204; Owner không tự rời được, phải chuyển quyền trước. |
| POST | `/spaces/:spaceId/owner-transfers` | Bearer | owner (theo 02-domain) | `TransferOwnershipRequest` | — | Chuyển quyền chủ xóm. 204 |
| GET | `/spaces/:spaceId/members/me/settings` | Bearer | member/guest (theo 02-domain) | — | `MemberSettings` | Cài đặt của tôi trong xóm |
| PATCH | `/spaces/:spaceId/members/me/settings` | Bearer | member/guest (theo 02-domain) | `UpdateMemberSettingsRequest` | `MemberSettings` | Sửa một phần cài đặt trong xóm. revision lệch → 409. |
| GET | `/spaces/:spaceId/invites` | Bearer | owner/admin (theo 02-domain) | — | `ListInvitesResponse` | Lời mời đang hiệu lực |
| POST | `/spaces/:spaceId/invites` | Bearer | owner/admin (member nếu space cho phép, theo 02-domain) | `CreateInviteRequest` | `Invite` | Tạo link/mã mời. 201 |
| DELETE | `/spaces/:spaceId/invites/:inviteId` | Bearer | owner/admin (theo 02-domain) | — | — | Thu hồi lời mời. 204 |
| GET | `/invites/:code` | công khai | có mã | — | `InvitePreview` | Xem trước lời mời. 30/phút/IP |
| POST | `/invites/:code/accept` | Bearer | có mã hợp lệ | — | `Member` | Nhận lời mời, thành thành viên. 201 |

#### moderation

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| POST | `/spaces/:spaceId/bans` | Bearer | owner/admin (theo 02-domain) | `BanRequest` | — | Cấm một user khỏi space. 204 |
| DELETE | `/spaces/:spaceId/bans/:userId` | Bearer | owner/admin (theo 02-domain) | — | — | Bỏ cấm. 204 |

#### zones

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/zones` | Bearer | member/guest (theo 02-domain) | — | `ListZonesResponse` | Zone và cài đặt |
| PATCH | `/spaces/:spaceId/zones/:zoneId` | Bearer | owner/admin (theo 02-domain) | `UpdateZoneRequest` | `Zone` | Đổi tên, privacy, mode của zone. Phát zone.configured → world gửi zone:configured. |
| GET | `/zones/:zoneId/access` | Bearer | owner/admin (theo 02-domain) | — | `ZoneAccess` | Danh sách được vào zone private. **Hoãn, chưa cài** (xem `_decisions.md` 23/10/2026) |
| PUT | `/zones/:zoneId/access` | Bearer | owner/admin (theo 02-domain) | `ZoneAccess` | `ZoneAccess` | Thay danh sách được vào zone private. **Hoãn, chưa cài** |

#### builds

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/quests` | Bearer | member/guest (theo 02-domain) | query | `ListSpaceQuestsResponse` | Nhiệm vụ của space, gồm công trình (kind = build) |
| GET | `/me/quests` | Bearer | chính mình | — | `ListMyQuestsResponse` | Nhiệm vụ tuần của tôi và của các xóm tôi tham gia |
| POST | `/quests/:questId/contributions` | Bearer | self: member; fund: owner/admin | `BuildContributionRequest` | `Quest` | Góp Xu cho công trình. **Idempotency-Key**; 201. api ghi ledger (`purchase`, ref `build`), phát build.contributed; worker cộng tiến độ, đủ mục thì mở area. Cảm ơn không có REST: dùng `thanks:send`. |

#### items

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/items` | công khai | ai cũng xem được | query | `ListItemsResponse` | Catalog món (cửa hàng) |
| GET | `/items/:itemKey` | công khai | ai cũng xem được | — | `Item` | Một món |
| GET | `/spaces/:spaceId/items` | Bearer | member/guest (theo 02-domain) | query | `ListSpaceItemsResponse` | Đồ vật của space (cả trong kho) |
| PATCH | `/space-items/:spaceItemId` | Bearer | owner/admin (theo 02-domain) | `MoveSpaceItemRequest` | `SpaceItem` | Dời đồ vật (hoặc lấy từ kho ra đặt). Phát item.moved → item:moved. |
| DELETE | `/space-items/:spaceItemId` | Bearer | owner/admin (theo 02-domain) | — | — | Cất đồ vật vào kho (đồ builtin như tủ, lịch không cất được). 204 |
| POST | `/space-items/:spaceItemId/upgrades` | Bearer | owner/admin (theo 02-domain) | — | `PurchaseResult` | Nâng cấp đồ vật (kệ tài liệu) bằng quỹ xóm. **Idempotency-Key**; 201 |
| POST | `/spaces/:spaceId/purchases` | Bearer | owner/admin; member đề xuất qua bình chọn (theo 02-domain) | `SpacePurchaseRequest` | `PurchaseResult` | Mua món cho space bằng quỹ xóm. **Idempotency-Key**; 201; 202 + vote_required nếu giá > 500 Xu (đề xuất). 409 insufficient_funds, slot_limit_reached, level_required. |
| GET | `/spaces/:spaceId/purchases` | Bearer | member (theo 02-domain) | query | `ListSpacePurchasesResponse` | Lịch sử mua của space |
| POST | `/me/purchases` | Bearer | chính mình | `UserPurchaseRequest` | `Purchase` | Mua wearable bằng Xu cá nhân. **Idempotency-Key**; 201 |
| GET | `/spaces/:spaceId/votes` | Bearer | member (theo 02-domain) | query | `ListVotesResponse` | Bình chọn mua đồ |
| GET | `/votes/:voteId` | Bearer | member (theo 02-domain) | — | `Vote` | Một bình chọn |
| PUT | `/votes/:voteId/ballot` | Bearer | member (guest không bỏ phiếu) (theo 02-domain) | `BallotRequest` | `Vote` | Bỏ phiếu (bỏ lại thì ghi đè) |
| DELETE | `/votes/:voteId` | Bearer | người tạo hoặc owner/admin (theo 02-domain) | — | — | Huỷ bình chọn đang mở. 204 |

#### wallet

| Method | Path | Xác thực | Quyền tối thiểu | Request | Response | Ghi chú |
|---|---|---|---|---|---|---|
| GET | `/me/wallets` | Bearer | chính mình | — | `MyWallets` | Xu, XP, cấp của tôi |
| GET | `/me/ledger` | Bearer | chính mình | query | `ListMyLedgerResponse` | Sổ Xu cá nhân |
| GET | `/spaces/:spaceId/fund` | Bearer | member/guest (theo 02-domain) | — | `Fund` | Quỹ xóm và cấp xóm |
| GET | `/spaces/:spaceId/ledger` | Bearer | member (theo 02-domain) | query | `ListFundLedgerResponse` | Sổ quỹ (công khai cho thành viên) |
| POST | `/spaces/:spaceId/fund/contributions` | Bearer | member (theo 02-domain) | `FundContributionRequest` | `Fund` | Góp Xu cá nhân vào quỹ xóm. **Idempotency-Key**; 201 |


## 9. Luồng tiêu biểu

| Luồng | Các bước |
|---|---|
| Đăng nhập email | `POST /auth/email/start` (Turnstile) → user bấm link `https://xom.app/auth/verify?token=…` (trang phải bấm mới gửi token, xem `11-screens.md`) → web gọi `POST /auth/email/verify` → nhận `AuthResult` + cookie. AccessToken giữ trong bộ nhớ, không localStorage |
| Hết hạn token | API trả 401 `token_expired` → web gọi `POST /auth/refresh` (cookie) → thử lại request một lần |
| Vào space | `GET /spaces/:spaceId` → `GET /spaces/:spaceId/world` (tải map) → `POST /connection-tokens` → mở WebSocket (`04-realtime.md`) |
| Mua đồ bằng quỹ | `POST /spaces/:spaceId/purchases` + `Idempotency-Key` → 201 `{outcome: completed, purchase, spaceItem}` hoặc 202 `{outcome: vote_required, vote}`; thành viên bỏ phiếu `PUT /votes/:voteId/ballot`; đủ phiếu thì worker/api mua và phát `item.purchased` |
| Tải file lên | `POST /spaces/:spaceId/files` → `PUT uploadUrl` thẳng lên R2 (kèm `uploadHeaders`, trong 5 phút) → `POST /files/:fileId/complete` → `files:changed` qua WebSocket |
| Tải file xuống | `GET /files/:fileId/download` → URL ký ngắn hạn ở `files.xom.app` (`Content-Disposition: attachment` trừ PDF và ảnh); ghi `file_opens` |
| Lịch | `POST /spaces/:spaceId/meetups` → `PUT /meetups/:meetupId/rsvp` → link `.ics` riêng từ `GET /me/calendar-feed` |

## 10. Đổi API

| Thay đổi | Cần làm |
|---|---|
| Thêm endpoint, thêm trường tuỳ chọn ở response, thêm giá trị enum ở response | Không đổi `/v1`. Client phải bỏ qua trường lạ và giá trị enum lạ |
| Xoá/đổi tên trường, đổi kiểu, thêm trường bắt buộc ở request | Thêm bản mới của **endpoint đó** ở `/v2` (không đổi cả API); giữ bản cũ ít nhất một bản phát hành |
| Mọi thay đổi | Sửa zod trong `packages/protocol/src/rest` → `bun run contracts` → commit `contracts/openapi.yaml`, cập nhật bảng ở §8 |

**Cách thêm bản `/v2` của một endpoint** (đã có sẵn cơ chế, chưa endpoint nào dùng):

1. Contract: `defineEndpoint({ operationId: "updateMeV2", method: "PATCH", path: "/me", version: 2, ... })`, schema mới nếu hình dạng đổi. Bản cũ thêm `deprecated: true, replacedBy: "updateMeV2"` (OpenAPI ghi `deprecated: true`). URL thật tính bằng `endpointPath(e)`.
2. api: handler mới có `@Version("2")` (api dùng `enableVersioning` kiểu URI, mặc định phiên bản 1). Endpoint `absolute` dùng `@Version(VERSION_NEUTRAL)`.
3. web: `request(method, path, body, { version: 2 })`.
4. Hết thời gian chuyển: xoá bản cũ ở contract và controller (commit có `!`).

Test tự kiểm: `defineEndpoint` chặn `version` sai, `version` cùng `absolute`, `deprecated` thiếu `replacedBy`, trùng method + URL; test protocol kiểm `replacedBy` có thật; `apps/api/test/routes.test.ts` đòi mọi route Nest trùng một endpoint trong contract theo method và URL có phiên bản.

## Lịch sử thay đổi

| Ngày | Nội dung |
|---|---|
| 17/10/2026 | Bản đầu (v1) |
| 18/10/2026 | `Post.audience`, `CreatePostRequest.audience` (mặc định `members` trong xóm, `followers` nếu không), `UpdatePostRequest.audience`; quyền đọc bài theo 02-domain §5.1 |
| 18/10/2026 | Bỏ `POST /posts/:postId/publish`; thêm `GET /recap-drafts/:sourceKind/:sourceId`; `POST /posts` nhận `recapSource`; `/me/recaps` trả `RecapDraft` |
| 19/10/2026 | Kiểm tra đầu vào/ra bằng `contract()` thay cho nestjs-zod/`ZodValidationPipe` (chủ dự án chốt giữ ngày 20/10/2026, xem `_decisions.md`); phiên bản theo từng endpoint (§10) |
| 19/10/2026 | `POST /auth/email/start`: hai link của cùng email cách nhau ít nhất 60 giây (`magicLinkCooldownSeconds`) |
| 20/10/2026 | §2 RefreshToken: trả về bản đầu (`Path=/v1/auth`, cookie chỉ để refresh, AccessToken EdDSA), bỏ thay đổi `42d4811`; thêm ân hạn 30 giây khi dùng lại token vừa xoay (chủ dự án duyệt, xem `_decisions.md`) |
| 20/10/2026 | §4 thứ tự thành viên là ngoại lệ (cũ trước); §2 kiểm `Origin` ở endpoint cookie; §9 đường dẫn `/auth/verify` (chủ dự án duyệt, xem `_decisions.md`) |
| 20/10/2026 | `POST /auth/email/start`: giới hạn theo IP đếm số email khác nhau (50/giờ) thay 20 request/giờ; §6 adapter bộ nhớ chỉ cho local/test, cách lấy IP (chủ dự án duyệt, xem `_decisions.md`) |
| 22/10/2026 | §5 Idempotency-Key lưu ở bảng `idempotency_keys`, giữ chỗ trước khi chạy, key gắn `operationId`; §6 header `RateLimit-Policy` + `RateLimit` (draft -11) thay ba header cũ; `ListFollowingResponse` có `handle` (chủ dự án duyệt, xem `_decisions.md`) |
