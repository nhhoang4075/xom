# Các quyết định đã chốt (đầu vào cho spec v0.1)

> File làm việc của điều phối viên: gom mọi quyết định đã chốt với chủ dự án (Hoàng) qua PRD v1.0, docs v2 và các cuộc trao đổi. Spec chính thức nằm ở các file `0x-…md`, `1x-…md`. Khi spec đã phản ánh hết, file này chỉ còn là lịch sử.
> Số liệu có ghi "(đề xuất)" là mặc định hợp lý, cân bằng lại sau beta.

## Phạm vi sản phẩm

- Xóm là **không gian sinh hoạt của nhóm**, không chỉ để học: làm việc tập trung, họp, làm dự án, giải trí chung, sự kiện. **Không đặt tên hay tính năng bó hẹp vào việc học.**
- Người dùng mẫu (PRD v1): An (sinh viên, nhóm bạn), Vy (trưởng CLB, workshop 30–40 người), Thầy Hùng (giảng viên, giờ tiếp sinh viên). Thêm: team làm dự án/làm việc.
- Ngoài phạm vi: app native, 3D/VR, tự viết SFU, thanh toán tiền thật.
- PRD v1 gốc (tóm tắt + HTML): `docs/_source/prd-v1.html`. PRD v2 (gamification, tech stack, hạ tầng): `docs/index.html`. Kiến trúc: `docs/kien-truc.html`. 16 doc học stack: `docs/stack/*.html`.
- Mục tiêu PRD v1: vào phòng < 30 giây; 50 người/space, 200 đồng thời toàn hệ thống; p95 trễ vị trí < 150 ms; video hiện < 3 giây; 60 FPS với 50 avatar trên laptop tầm trung; ≥ 95% cuộc gọi kết nối.
- Tính năng PRD v1 (P0/P1/P2) vẫn giữ, trừ những gì bị thay ở dưới: mạng xã hội (hồ sơ, follow user/space, post, recap, feed, thông báo, tìm kiếm), thế giới 2D (Tiled, va chạm, zone private/quiet, đồ vật tương tác, sân khấu, emote, trình chỉnh map, đi theo người khác), video (proximity, zone, prejoin, làm mờ nền MediaPipe, chia sẻ màn hình, filter AR P1, đo tập trung P1 tự bật), cộng tác (bảng trắng tldraw, ghi chú Tiptap, lịch sử phiên bản P2), quản lý space (tạo từ template, vai trò owner/admin/member/guest, kiểm duyệt, thống kê).

## Stack (đã chốt)

- Bun workspaces monorepo; TypeScript strict; Biome; `bun test`; Playwright E2E; k6.
- Web: Next.js + React + Tailwind + TanStack Query + Zustand, chạy trên **Railway** (Singapore, cùng private network với api và world), Cloudflare proxy phía trước cache file tĩnh. **Chủ dự án đổi ngày 20/10/2026**; bản đầu chọn Cloudflare Workers (`@opennextjs/cloudflare`). Lý do: web của Xóm chủ yếu chạy ở trình duyệt, phần nặng (WebSocket tới world, REST tới api) vẫn đi về Railway Singapore, nên chạy web ở biên lợi ít; Railway cho môi trường Node/Bun đầy đủ, không cần adapter OpenNext và Wrangler, một nền tảng cho mọi app. Đổi lại: chi phí cố định hằng tháng thay vì gói theo request.
- Game: **Phaser 4.2.1** + **Tiled** (map orthogonal JSON). Lớp nền dùng `TilemapGPULayer`; WebGL bắt buộc.
- API: **NestJS chạy trên Bun** + Drizzle. Kiểm tra đầu vào/ra bằng hàm `contract(operationId)` (`apps/api/src/contract.ts`) đọc bảng endpoint của `packages/protocol`; OpenAPI/AsyncAPI/JSON Schema sinh từ `packages/protocol` bằng generator `contracts/`. **Không dùng nestjs-zod và @nestjs/swagger** (chủ dự án chốt 20/10/2026; bản đầu chọn hai thư viện này). Lý do: giữ một nguồn contract duy nhất là `packages/protocol` (swagger sinh từ controller sẽ thành nguồn thứ hai); nestjs-zod 5.5 chỉ hỗ trợ Nest 10–11 trong khi api chạy Nest 12; định dạng lỗi `validation_failed` theo `05-api.md` §3 có sẵn. Điểm yếu phải sửa (#54): kiểu đang ghi tay `<T>`, và handler có thể quên gọi `contract()`. Controller mỏng; use case là hàm thuần ở `packages/services`; port lắp bằng DI token (`{ provide: MEDIA, useFactory: createMedia }`).
- World: `Bun.serve` WebSocket, MessagePack, tick 15 Hz.
- Collab: Hocuspocus 4.7 (lớp `Hocuspocus` + `Bun.serve` + `crossws`), Yjs, tldraw, Tiptap. Lưu `collab_docs(name text pk, kind, yjs_state bytea, text_preview, updated_at)`; debounce 2000 ms, maxDebounce 10000 ms.
- Worker: đọc Redis Streams (EventBus, consumer group); BullMQ chỉ cho job nội bộ.
- Dữ liệu: PostgreSQL 17, Redis, Cloudflare R2. Media: LiveKit Cloud (dự phòng Cloudflare Realtime). Turnstile chống bot.
- Hạ tầng: Railway (web, api, world, collab, worker, Postgres, Redis; region Singapore; private network), Cloudflare DNS/proxy/R2, LiveKit Cloud. Sentry. 3 môi trường: local (adapter giả, không cần mạng), staging, production.
- Port (12 + 1): MediaProvider, MediaClient, Recorder, ObjectStore, HumanCheck, IdentityProvider, Mailer, Notifier, EventBus, JobQueue, LlmProvider (tuỳ chọn), Clock, **FileScanner** (mới, làm sau beta).
- Ngôn ngữ khác (Go/Python) tham gia qua `contracts/` (OpenAPI, AsyncAPI, JSON Schema); JWT EdDSA, public key ở `/.well-known/jwks.json`.

## Cấu trúc và đặt tên code (chủ dự án chốt 20/10/2026)

Luật đặt file chi tiết ở `AGENTS.md` ("Đặt file ở đâu"). Việc di chuyển: #42.

- **Module của `packages/core`** (chủ dự án chọn 20/10/2026, mục S9 ở #46): luật theo miền nằm chung trong `core/src/rules/` (`zone.ts`, `focus.ts`, `economy.ts`, `permissions.ts`…), không tách thư mục `zones/`, `focus/`, `economy/`, `proximity/` như bản đầu của `03-architecture.md` §3. Lý do: `02-domain.md` đã chỉ `core/src/rules/*` là contract máy đọc được của các bảng luật, nên mọi luật ở một chỗ cho dễ đối chiếu; tầm gần là việc của `sim`. Đã sửa bảng ở 03 §3.
- **Chọn adapter theo env** (chủ dự án chọn 20/10/2026, mục S7 ở #46): một factory dùng chung trong `packages/adapters` (đọc env, chọn adapter thật hay giả); app chỉ gọi factory. Bản đầu của `03-architecture.md` §3 ghi mỗi app có `runtime.ts` riêng. Lý do: api, world (và sau này worker) cần cùng một cách chọn; mỗi app một bản là lặp code và dễ lệch. Đã sửa bảng ở 03 §3.
- **Helper optimistic của web** ở `apps/web/src/hooks/` (theo cây thư mục web ở trên); đã sửa đường dẫn ở `10-ui.md` §6.3. Câu "xây trên `useOptimistic`" chưa đổi, chờ quyết mục D15 ở #46.
- **Thư mục dùng chung** của mọi package tên là `shared/`. Không đặt tên file chung chung (`common.ts`, `utils.ts`, `helpers.ts`, `http.ts`, `system.ts`, `runtime.ts`); tên file nói đúng trách nhiệm. `packages/protocol/src/common.ts` tách thành `primitives.ts` (kiểu cơ bản) và `registry.ts` (`named`, `contractRegistry`).
- **`apps/api/src`** chia theo tính năng, mỗi tính năng một NestJS module: `auth/`, `me/`, `spaces/`, `users/`… (controller + `*.module.ts`); hạ tầng ở `shared/` (`errors.ts`, `contract.ts`, `cookies.ts`, `write-guard.ts`, guard xác thực). `main.ts`, `app.ts` ở gốc; `config.ts`, `tokens.ts` ở `config/`. `http.ts` bị tách hết.
- **Lắp port trong api theo `03-architecture.md` §4**: mỗi port một DI token (`DB`, `CLOCK`, `IDS`, `MAILER`, `IDENTITY`, `TOKEN_SIGNER`…), bỏ token gộp `DEPS`; controller `@Inject` đúng port cần rồi ghép object đưa cho use case. Use case trong `packages/services` vẫn nhận port qua một object tham số (services không import Nest; world và worker gọi cùng use case), nhưng khai báo **đúng phần cần dùng** (`Pick<Deps, …>`), không nhận cả `Deps`.
- **`packages/services/src`** chia theo miền: `auth/`, `users/` (hồ sơ, cài đặt tách file), `spaces/` (xóm, thành viên, lời mời), `world/` (use case world gọi), `economy/`, `social/`, `shared/` (`deps.ts`, `errors.ts`).
- **World đọc và ghi DB qua `packages/services`** (theo `03-architecture.md` §4), bỏ `apps/world/src/persistence.ts` và phần truy vấn của `profile.ts`. Luật quyền (như `checkDm`) ở `packages/core/src/rules`.
- **`packages/db/src/queries`** chỉ giữ truy vấn không có luật nghiệp vụ. Luật về `core`; use case khoá ví, mua, thưởng (`services/economy`) và đọc feed (`services/social`) chuyển khỏi `db`. `splitReward` chỉ còn bản ở core.
- **`apps/world/src/world.ts`** tách: `server.ts` (kết nối), `space-runtime.ts` (SpaceSim từng xóm, tick, delta), `membership.ts` (kiểm tra lại thành viên). Class runtime đổi tên `WorldServer` (không trùng DTO `World`). Hằng số có con số trong spec chuyển vào `packages/core/src/rules`; hằng kỹ thuật để đầu file dùng nó.
- **`apps/web/src`**: `app/` (trang), `providers/` (Context + hook đi kèm), `hooks/` (hook dùng lại không gắn provider), `components/` (component của Xóm dùng ở nhiều trang), `lib/api/` (client REST), `lib/world/` (client WebSocket, model, input), `lib/` (hàm thuần không React). Chừa chỗ cho `stores/` (nếu dùng Zustand), hook truy vấn trong `hooks/` (nếu dùng TanStack Query), `packages/world-view` thay `map-canvas.tsx` (Phaser), theo quyết định stack web.
- **File trang** chỉ chứa JSX bố cục của chính nó, không khai báo component khác. Component riêng của một trang ở `app/<route>/_components/`; khi trang thứ hai dùng thì chuyển lên `components/`.
- **Kiểu DTO** do `@xom/protocol` export, cùng tên schema: response và message server gửi là `z.output`, request và message client gửi là `z.input`. Bỏ `packages/services/src/dto.ts` và hậu tố `Dto` ở web. Nơi nhận request đã kiểm tra (services, sau `contract()`) dùng `z.output<typeof X>` vì request có `.default()` thì kiểu sau kiểm tra khác kiểu bên gửi; không export tên thứ hai (chủ dự án chốt 20/10/2026).
- **Adapter**: thư mục theo port, file theo cách làm (`mailer/resend.ts`, `mailer/console.ts`, `token-signer/eddsa.ts`, `clock/wall-clock.ts`, `clock/fake.ts`).
- **Một tên, một nguồn**: enum, hằng số luật, mã lỗi, kiểu chỉ định nghĩa một lần, nơi khác import.
- **Tên file** kebab-case (`member-panel.tsx`), component PascalCase. Test ở `test/` với thư mục con trùng `src/`.

## Thứ tự làm stack web (chủ dự án chốt 20/10/2026, #44)

Stack giữ như mục "Stack (đã chốt)"; mục này chốt **khi nào** và **dùng tới đâu**.
- **TanStack Query** cho dữ liệu REST, làm ngay sau phần web của #42 và trước #49. Helper optimistic (10-ui §6.3) viết trên `useMutation` có `scope` (các lần lưu cùng tài nguyên chạy lần lượt); câu "xây trên `useOptimistic`" quyết ở D15 (#46).
- **Zustand** cho state giao diện đổi thưa (panel, chat, trạng thái kết nối, thẻ xin vào, online), ở `apps/web/src/stores/`. Vị trí avatar (15 Hz) **không đi qua React**: Phaser đọc thẳng từ model thế giới mỗi frame. Làm cùng Phaser.
- **Phaser 4 + Tiled** (`packages/world-view`, map Tiled đầu tiên, `maps:build`): làm sau tái cấu trúc #42. Art đã mua chưa nhận được (thanh toán đang treo), nên dùng hình tạm (ô màu, sprite đơn giản) có cùng kích thước và cấu trúc lớp để thay art thật sau, không đổi code.
- **Deploy**: dựng staging sau #55; web, api và world đều lên Railway (xem mục Stack). Nhánh deploy: xem mục "Nhánh deploy staging và production".
- **`apps/worker`** dựng khi làm thưởng Xu (F-ECO-02, kéo theo Redis và EventBus); **`apps/collab`** khi làm bảng trắng và ghi chú.
- **Playwright E2E, k6, Sentry**: để sau, tập trung xây tính năng trước. Trong lúc chưa có E2E, mỗi PR tái cấu trúc phải thử tay luồng chính (đăng nhập, tạo xóm, vào xóm và đi lại, F5 rồi đi tiếp).

## Code lệch spec: quyết định từng mục (chủ dự án duyệt 20/10/2026, #46)

Mục có "đổi spec" đã sửa spec trong cùng PR; mục "sửa code" có issue.
- **A9 thứ tự thành viên**: đổi spec. Danh sách thành viên là ngoại lệ của quy ước "mới trước", trả **cũ trước** (bảng tên: người lập và người vào sớm đứng đầu). **Cursor**: sửa code theo `05-api.md` §4 (#65) (base64url `(sortKey, id)` ký HMAC bằng khoá riêng, không hết hạn); không dùng `TokenSigner` (sau #55 nó ký JWT xác thực).
- **D13 `MemberSettings`, `DeviceSettings`**: spec tự mâu thuẫn từ bản đầu (02 §6.2–6.3 khác 05 §3). Lấy 05 §3 và contract làm chuẩn, giống `UserSettings`; `muteSpace` giữ nghĩa của `muted` cũ. Khoá có ý nghĩa sản phẩm còn thiếu (`micOnJoin`, `camOnJoin`, `skipPrejoin`, `noiseSuppression`, nền ảnh, âm lượng radio/hiệu ứng) thêm khi làm tính năng (bảng ở 02 §6.3).
- **D14 đường dẫn**: trong xóm dùng `/s/:spaceId` (đổi spec 11): slug chỉ có từ cấp xóm 3 nên không làm đường dẫn chính được; xóm có slug thì `xom.app/<slug>` chuyển hướng. Trang `/` giữ theo spec (S1 giới thiệu, ai cũng vào): sửa code khi làm S1, phần đang ở `/` chuyển sang `/home`.
- **D15 helper optimistic**: đổi spec 10 §6.3 thành "xây trên `useMutation` + `scope` của TanStack Query" thay `useOptimistic`: `useOptimistic` chỉ hiện giá trị tạm trong một action, không xếp hàng các lần lưu cùng tài nguyên (luật 2 của §6.3).
- **A7 trang xác minh magic link**: spec tự mâu thuẫn (05 §9 `/login/verify`, 11 `/auth/verify`); chọn `/auth/verify` theo spec màn hình, sửa 05.
- **D11 hạn vé đi qua**: spec tự mâu thuẫn (02 §4.3 2 phút, 04 §8 60 giây); chọn **60 giây**: người xin đứng sát cửa (≤ 2 ô), vé ngắn thì cửa khoá "mở" cho một người ít lâu. Sửa 02.
- **Xin vào phải đứng gần cửa**: giữ như spec (bấm xin khi cách ranh giới ≤ 2 ô; đi xa > 4 ô thì lượt xin tự huỷ) để người trong phòng thấy ai đang chờ, chặn xin từ xa hàng loạt, và lời xin luôn ứng với người đang đứng chờ. Spec tự mâu thuẫn về khoảng tự huỷ (02 §4.3 > 3 ô, 04 §8 > 4 ô); chọn **4 ô** để người chờ nhích vài bước không bị huỷ oan. Sửa 02.
- **R11 hạn ý định 300 ms**: bổ sung vào 04 §3 (rớt mạng thì avatar tự dừng; client khác cần biết để lặp ≤ 100 ms).
- **R12**: bổ sung 04 §8 tối đa 3 lần xin vào mỗi 5 phút mỗi zone (mỗi lần xin báo cả phòng); bổ sung 04 §2 ngoại lệ frame > 16 KB bị runtime đóng (1009) không kèm `connection:closing`.
- **A8 chống CSRF**: bỏ `writeGuard` cho mọi request; bổ sung 05 §2: endpoint nhận cookie (`/auth/refresh`, `/auth/logout`) bắt buộc `Origin` hợp lệ (`staging.xom.app` và `xom.app` cùng site nên `SameSite` không đủ). Body không phải JSON trả **400** `bad_request` theo bảng lỗi 05 §3 (sửa code, không phải 415). Làm trong #55.

## Handle và giới hạn theo IP (chủ dự án duyệt 20/10/2026)

- **`handle`** 3–30 ký tự `^[a-z0-9_]{3,30}$`: spec tự mâu thuẫn (01 F-SOC-01 ghi 3–20, 06 ghi 3–30); chọn 30 vì handle tự sinh cần chỗ cho đuôi chống trùng và DB đã ràng buộc 3–30. Sửa 01. Zod đang cho phép dấu chấm là lỗi code (#51).
- **Magic link theo IP**: bản đầu 05 ghi "20/giờ/IP". Đổi thành **tối đa 50 email khác nhau mỗi giờ từ một IP**: người dùng là lớp học, CLB dùng chung Wi-Fi (chung IP), 20 request/giờ chặn cả một buổi workshop; giới hạn IP chỉ để chặn bot rải thư tới nhiều địa chỉ, còn spam một hộp thư đã có giới hạn theo email.
- **Đếm rate limit** bằng Redis như 05 §6 (port `RateLimiter`); adapter bộ nhớ chỉ cho local và test.
- **IP người dùng**: lấy theo cấu hình proxy; qua Cloudflare thì đọc `CF-Connecting-IP` chỉ khi request thật sự đi qua Cloudflare. Kiểm trên staging trước khi bật giới hạn.
- **Turnstile** theo spec, làm khi dựng staging (cần site key thật).

## Đóng lượt `zone_visits` khi world khởi động lại (chủ dự án duyệt 21/10/2026)

- Spec 06 đã ghi `left_at` = "lần cuối thấy kết nối", nhưng chưa nói lưu mốc đó ở đâu; code đang điền giờ world bật lại, nên mỗi lần deploy hoặc sập, người đang trong zone bị tính thêm khoảng world tắt (sai `meetup_attendance`, Xóm Wrapped).
- Chọn **cột `last_seen_at` trên từng lượt `zone_visits`** (phương án A), không chọn bảng heartbeat chung cho mỗi world (B): gắn mốc vào từng lượt, dễ hiểu, `focus_sessions` dùng lại được cùng cách; sai lệch tối đa một chu kỳ cho từng người.
- World cập nhật `last_seen_at` của các lượt đang mở theo lô, **tối đa 30 giây một lần**; khi khởi động lại, `left_at = last_seen_at` (không nhỏ hơn `entered_at`).
- Sửa 06 (cột của `zone_visits`, câu về world khởi động lại).

## Làm tròn phần Xu vào quỹ xóm (chủ dự án duyệt 21/10/2026)

- Spec tự mâu thuẫn: 02 §3.4 ghi `fundShare(x) = ⌊(20x + 50)/100⌋` (20%, làm tròn nửa lên), 06 §4 ghi `grantReward` "20% (làm tròn xuống, đề xuất)". Code có hai bản `splitReward` theo hai cách, bản đang cộng tiền thật (`db/queries`) làm tròn xuống.
- Chọn **làm tròn nửa lên theo 02 §3.4**: 02 là bảng luật gốc của kinh tế (công thức và ví dụ), `core/src/rules` là nơi định nghĩa luật (quyết định S9); tỉ lệ thực vào quỹ sát 20% hơn. Thưởng 1–2 Xu vào hết ví người nhận.
- Sửa 06 §4 trỏ về `fundShare` của 02. `splitReward` chỉ còn bản ở core (quyết định "Cấu trúc và đặt tên code").

## Tên đơn vị tiền trong code: `coin` (chủ dự án duyệt 21/10/2026)

- Glossary tự mâu thuẫn: §1 "Code (TS, Go, Python…) | Tiếng Anh", nhưng mục tiền ghi `Xu` (`currency: 'xu'`) và cấm "coin". Đây là thực thể duy nhất có tên tiếng Việt trong code; chủ dự án không muốn trộn Việt và Anh trong tên thực thể.
- Trong code đổi thành **`coin`**: `currency: 'coin'`, số lượng là `coins` (`reward_coins`, `rewardCoins`, `userCoins`, `fundCoins`, metric `coins`), token màu `coin` / `coin-soft` / `coin-text`. Giao diện vẫn hiện **"Xu"**, như `Space` hiện "Xóm". Lệnh cấm chuyển thành: không dùng `xu` trong code, không hiện "coin"/"point" trên giao diện.
- Giữ nguyên hai trường hợp cận biên: `xom` (tên sản phẩm: `@xom/*`, cookie `xom_rt`, hàm DB `xom_*`) và mã đồ `top_ao_dai` (tên riêng của trang phục, tiếng Anh cũng gọi "ao dai").
- Sửa 00, 02, 06, 10 cùng PR với code (theo quy định của glossary).

## Nhánh deploy staging và production (chủ dự án duyệt 22/10/2026)

- Bản đầu (PRD v1, `docs/stack/railway.html`, `docs/index.html`): staging tự deploy từ nhánh `develop`, production từ `main`.
- Chọn: **staging tự deploy từ `main`**, bật **Wait for CI** (CI thất bại thì Railway bỏ qua lần deploy đó); migration chạy bằng pre-deploy command, không dựa vào Wait for CI. **Production deploy theo tag `v*`**: GitHub Actions bắt sự kiện đẩy tag rồi chạy `railway up` vào environment production; production tắt tự deploy theo nhánh. Phần production làm khi có production.
- Lý do: repo chỉ có `main`, mọi PR squash merge vào `main` và rebase theo `origin/main` (AGENTS.md); thêm `develop` là thêm một bước merge và phải đổi đích các PR đang mở, trong khi chưa có production nên nhánh thứ hai chưa mang lại gì. Railway không tự deploy theo tag (chỉ theo nhánh), nên tag cần một workflow GitHub Actions.
- Tag phiên bản không xoá hay dời sau khi đã đẩy; lỗi thì gắn tag mới. Khi có production thì bật ruleset chặn xoá/ghi đè tag `v*`.

## Rà soát PR của teammate, 22/10/2026 (chủ dự án duyệt 22/10/2026)

Quyết định rút ra khi soát 8 PR của BienKieu1411 (#15, #16, #19, #20, #59, #61, #62, #63) so với `main` sau #82.

- **Idempotency-Key lưu ở Postgres.** Bản đầu (05 §5): "bảng/Redis `idem:{userId}:{key}` … (đề xuất)". Chọn: bảng `idempotency_keys` (06 §2), PK `(user_id, key)`, INSERT giữ chỗ **trước** khi chạy thao tác, kết quả ghi trong cùng transaction; key gắn `operationId` (cùng key, endpoint khác: 409). Lý do: #63 lưu trong bộ nhớ và kiểm rồi mới ghi, nên hai request song song cùng key vẫn tạo hai xóm, mất khi khởi động lại và không chia sẻ giữa các tiến trình; chưa có Redis. Cơ chế chung đọc cờ `idempotent` của contract, không viết riêng trong từng controller.
- **Rate limit qua port `RateLimiter`**, giữ như mục "Handle và giới hạn theo IP": adapter bộ nhớ cho local/test, Redis cho staging/production. Đọc cờ `rateLimit` của contract.
- **Header rate limit theo draft-ietf-httpapi-ratelimit-headers bản -11**: `RateLimit-Policy` + `RateLimit` (05 §6). Bản đầu: `RateLimit-Limit`/`-Remaining`/`-Reset` (đề xuất), không ghi đơn vị của `-Reset`. Lý do: ba header đó đã bị bỏ khỏi bản nháp hiện tại; kiểu mới báo được nhiều luật cùng lúc (theo IP, theo user, riêng từng endpoint), đúng với 05 §6. Cái giá: client phải đọc Structured Fields, bản nháp còn có thể đổi (ghim bản -11).
- **`ListFollowingResponse` có `handle`** (nullable: có khi `targetKind = user`, `null` khi là space). Bản đầu thiếu trường này nên giao diện không dựng được link `/u/:handle` trong danh sách "đang theo dõi".
- **Phím tắt xin vào Alt + Y / Alt + N nhận theo `event.code`** và `preventDefault()` (10 §7.1). Bản đầu ghi "không đụng phím gõ chữ", nhưng trên macOS Option + chữ có gõ ra ký tự ("¥", phím chết) nên `event.key` không dùng được. Cái giá: theo vị trí phím, bàn phím QWERTZ phải bấm phím in chữ Z.
- **Mặc định lời mời: 100 lượt, hạn 7 ngày** (02, bảng quyền). Trước đó `rules/limits.ts` có `INVITE.maxUses = 100` (đề xuất) nhưng contract mặc định không giới hạn và spec không ghi số. Lý do: link lộ ra ngoài không dùng được vô hạn; người tạo vẫn chọn số khác (tối đa 1000) hoặc không giới hạn.
- **Route giả kho file `/dev/objects/*` (#13, #16)**: khai báo trong contract mức `public` (vẫn kiểm chữ ký HMAC và hạn của URL), `requireJsonBody` bỏ qua đúng tiền tố này, route chỉ đăng ký khi `APP_ENV` là `dev`/`test` (có test production không có route). Không nới `AuthGuard` theo kiểu ngoại lệ ẩn.
- **Thứ tự**: chuyển helper optimistic sang TanStack Query (như mục "Thứ tự làm stack web") **trước** khi merge #19, #20, #59; #20 dùng helper cursor của #65 (A9), không tự ký cursor.
- **Thư mục công cụ `.agenthub/`** của teammate: thêm vào `.gitignore` và `biome.json` (Biome không đọc `.gitignore`) trong một PR `chore` riêng, như `.claude/`.
- **Tên helper lưu optimistic: `useOptimisticPatch`** (10 §6.4, #86). Bản đầu nhắc tên `useOptimisticResource` của hàng đợi tự viết cũ; helper mới xây trên `useQuery` + `useMutation` của TanStack Query theo §6.3 luật 1 nên đổi tên. Chỉ đổi tên, không đổi hành vi.
- **Ảnh đại diện nhận JPEG làm dự phòng** (06 §6, #16). Bản đầu: key `users/{userId}/photo/{uuidv7}.webp`, chỉ WebP. Chọn: trình duyệt xuất WebP; nếu không xuất được (canvas trả về loại khác, ví dụ Safari cũ) thì xuất JPEG, key đuôi `.jpg`. `PhotoUploadRequest.contentType` chỉ nhận `image/webp` hoặc `image/jpeg` (ảnh luôn được cắt và chuyển trên máy trước khi tải lên). api kiểm đuôi key khớp `Content-Type` của object. Lý do: không phải trình duyệt nào cũng mã hoá được WebP từ canvas; chặn hẳn thì người dùng đó không đặt được ảnh. Cái giá: hai định dạng trong kho, JPEG nặng hơn WebP cùng chất lượng.
- **Theme áp trước khi vẽ bằng cookie `xom_theme`** (10 §8, #59). Bản đầu: "lưu server, áp `data-theme` trên `<html>` trước khi vẽ để không nháy", nhưng không nói cách làm; bỏ `localStorage` thì không còn gì chạy trước lần vẽ đầu. Chọn (chủ dự án chọn phương án A, 22/10/2026): web đặt cookie `xom_theme` (`system`/`light`/`dark`, không `HttpOnly`, `Secure; SameSite=Lax; Path=/; Max-Age=31536000` tức 1 năm) khi lưu cài đặt; `layout.tsx` đọc cookie phía server và ghi `data-theme` ngay trong HTML đầu tiên; xoá cookie khi đăng xuất; giá trị ngoài enum bị bỏ qua. Server vẫn là nguồn sự thật, cookie chỉ là bản sao để vẽ sớm. Sau mỗi lần đăng nhập và tải cài đặt, web áp theme, motion và ghi lại cookie theo tài khoản hiện tại ở mức toàn app (không chỉ trong `/settings`), nên đổi tài khoản trên cùng máy vẫn ra đúng theme. Hạn 1 năm (chủ dự án chọn 22/10/2026, thay cho session cookie) để máy quen vẽ đúng ngay từ lần đầu; đổi lại, trên máy dùng chung mà không đăng xuất thì trang đăng nhập có thể nháy theme của người trước; vào máy mới chưa có cookie thì áp theme sau khi tải cài đặt. Lý do: không nháy sáng khi người dùng chọn Tối, không thêm khoá `localStorage`.
- **`rateLimit` trong contract là dữ liệu có cấu trúc** (05 §6, #63). Bản đầu: chuỗi mô tả tự do (`"5/phút/IP"`, `"1/ngày/space/user (đề xuất)"`), guard phải tách bằng regex và rơi về 120/phút khi không khớp (mở theo mặc định). Chọn (chủ dự án chọn, 22/10/2026): `rateLimit: [{ limit, window, scope }]`, `window` là `minute`/`hour`/`day`, `scope` là `user`/`ip`/`email`/`token`/`user_in_space`; một endpoint có thể có nhiều luật (áp tất cả). Phần mô tả khác (khoảng cách tối thiểu, ghi chú "chưa làm") chuyển sang `notes`. Lý do: máy đọc được, không đoán chuỗi, thêm endpoint không thể vô tình thoát giới hạn.

## Thế giới, realtime, media

- Server quyết định vị trí; client dự đoán cho avatar của mình, nội suy người khác trễ ~100 ms. `avatar:move` tối đa 20 lần/giây.
- **Nhìn toàn cảnh**: ai cũng nhận vị trí cả space. Giai đoạn 1: một topic mỗi space, mỗi tick một message gộp (đến ~100–150 người/space). Giai đoạn 2 (> 150–200 người): world ghép message riêng cho từng connection, trong khung nhìn 15 Hz, ngoài khung 5 Hz làm tròn 1/4 ô; client gửi `camera:view`. **Bỏ chia topic theo ô 16×16** (QĐ-4 PRD v1).
- Mức zoom: gần (≥ 24 px/ô, đủ chi tiết, tên), vừa (16–24 px/ô, tên chỉ bạn bè/nhóm, video thu thành chấm), toàn cảnh (< 16 px/ô, hình nhỏ màu theo trạng thái, zone đang họp hiện "🎥 4"). Âm thanh luôn theo vị trí avatar, không theo camera.
- Proximity: bật khi < 3 ô, tắt khi > 3,6 ô; tối đa 12 luồng video nhận cùng lúc.
- Media room: `space-{spaceId}` cho proximity, `zone-{zoneId}` cho mỗi zone; token do API ký sau khi kiểm tra quyền, hết hạn 1 giờ.
- Video: VP8 + simulcast 180/360/720 mặc định; chia sẻ màn hình 1080p15 `contentHint: "detail"` (chế độ Văn bản) hoặc chế độ Video; Opus speech + DTX + RED; `adaptiveStream` + `dynacast`. Cài đặt người dùng: gửi Tự động/Tiết kiệm/Chuẩn/Cao; nhận Tự động/Tiết kiệm dữ liệu/Chỉ âm thanh.
- Xử lý ảnh trên máy người dùng; tự tắt hiệu ứng nếu FPS < 24.

## Phòng: đặt tên, khoá, xin vào (đã chốt hướng)

- Mỗi zone có **tên do space đặt** (mặc định lấy từ template, ví dụ "Phòng họp A"); Owner/Admin đổi tên và cài đặt (privacy, mode). **Tên phòng không đổi theo sự kiện** hay bất cứ gì khác.
- **Khoá phòng**: khi đang họp, người trong một zone `open` bấm khoá. Người ngoài đi tới cửa thì bị chặn (world coi ranh giới zone là tường) và thấy nút **Xin vào**. Người trong phòng nhận thông báo "An muốn vào", bất kỳ ai trong phòng chấp nhận hoặc từ chối; không ai trả lời trong 60 giây thì coi như từ chối (đề xuất). Được chấp nhận thì đi vào được.
- Khoá tự mở khi người cuối cùng rời zone. Trên bản đồ zone khoá hiện biểu tượng ổ khoá (thấy cả ở mức toàn cảnh).
- Đề xuất: Owner/Admin vào thẳng được (quyền điều hành), có thông báo cho người trong phòng; người được mời của sự kiện đang diễn ra ở zone đó cũng vào thẳng.
- Khác với zone `private` (cài đặt lâu dài, theo danh sách `zone_access`): khoá là trạng thái tạm thời, do người đang ở trong quyết định.

## Cài đặt người dùng (đã chốt hướng)

Ba tầng, lưu ở ba chỗ:

| Tầng | Lưu ở | Ví dụ |
|---|---|---|
| **Cài đặt tài khoản** (`UserSettings`) | Server (Postgres), đi theo tài khoản sang mọi máy | giao diện sáng/tối/theo hệ thống, ngôn ngữ, múi giờ; thông báo theo loại × kênh (trong app, đẩy, email); riêng tư (ai nhắn DM được, ai thấy mình online, hiện "đang tập trung" hay không); tập trung (nhịp mặc định, có trả lời hỏi thăm qua thông báo đẩy, tự mở mic giờ nghỉ); hiển thị (hiện bong bóng chat, tên trên bản đồ ở mức vừa); giảm chuyển động |
| **Cài đặt trong một xóm** (`MemberSettings`) | Server, gắn với `space_members` | tắt thông báo xóm này, tắt thông báo chat space, ghim xóm lên đầu |
| **Cài đặt thiết bị** (`DeviceSettings`) | Trình duyệt (localStorage), không gửi lên server | camera/mic/loa đang chọn, lật hình mình, làm mờ nền (phụ thuộc sức máy), chất lượng video gửi/nhận, âm lượng, mức zoom và bố cục panel lần cuối |

Quy tắc: thứ gì phụ thuộc phần cứng hoặc mạng của máy đang dùng thì là cài đặt thiết bị; còn lại đi theo tài khoản. Cài đặt tài khoản có giá trị mặc định, chỉ lưu phần người dùng đã đổi; schema có `version` để thêm trường không phá dữ liệu cũ.

**Khoá `UserSettings` (chủ dự án chốt 20/10/2026).** Giữ bộ khoá theo contract `packages/protocol/src/rest/users.ts`, đang ghi ở `02-domain.md` §6.1, thay cho bộ khoá ở bản spec đầu (`646cfd5`). Bộ khoá này do code đặt trước rồi spec mới sửa theo (commit `751c1dc`); chủ dự án đã xem lại từng khoá và giữ. Khác bản đầu:
- Gom nhóm `privacy.*`, `focus.*`, `display.*`; đổi tên `language` → `locale`, `answerCheckViaPush` → `focus.checkViaPush`, `autoUnmuteOnBreak` → `focus.unmuteOnBreak`, `notify` → `notifications`.
- `reducedMotion`: `system` · `on` · `off`, mặc định `system` (theo `prefers-reduced-motion` của máy), thay bool.
- Riêng tư không dùng mức "bạn bè": `privacy.dmFrom` có `following` (người mình theo dõi); `privacy.presenceVisibleTo` là `everyone` · `shared_spaces` · `nobody`, **mặc định `shared_spaces`** (người cùng xóm thấy mình online).
- `display.showNamesAtMidZoom` là bool (mặc định `true`).
- `privacy.appearInRecaps` và `focus.autoJoinZoneRhythm` thêm khi làm recap và nhịp chung (bảng "Chưa có trong contract" ở 02 §6.1).
- Có thêm `version`, `revision` (chống ghi đè, 409) và `updatedAt`.

**Xác thực theo bản spec đầu (chủ dự án chốt 20/10/2026).** Bỏ thay đổi ở commit `42d4811` (cookie `xom_rt` có `Path=/` và là phiên cho mọi endpoint, AccessToken HMAC): thay đổi đó do code làm lệch rồi sửa spec cho khớp, không được duyệt. Giữ đúng `05-api.md` §2: AccessToken JWT EdDSA 15 phút gửi bằng `Authorization: Bearer`, JWKS ở `/.well-known/jwks.json`, cookie `xom_rt` chỉ là RefreshToken với `Path=/v1/auth`, xoay vòng mỗi lần refresh. Việc sửa code: #55.

**Ân hạn khi xoay RefreshToken (chủ dự án duyệt 20/10/2026).** Bản đầu: "dùng lại token đã xoay → thu hồi cả chuỗi", không có ngoại lệ. Vì web giữ AccessToken trong bộ nhớ và refresh mỗi lần tải trang, nhiều tab cùng tải (trình duyệt khôi phục phiên, mở nhiều tab) hoặc response refresh bị mất sẽ gửi lại token vừa xoay, và người dùng bị đăng xuất ở mọi nơi dù không bị đánh cắp (đã tái hiện ở mức services, #52). Quyết định:
- Server: trong **30 giây** sau `rotated_at` (cấu hình được), dùng lại token đó **trả về đúng token kế tiếp đã cấp** (không cấp thêm token mới, chuỗi không phân nhánh). Quá 30 giây mới coi là đánh cắp và thu hồi cả chuỗi như bản đầu.
- Web: các tab dùng chung một lần refresh bằng Web Locks API (`navigator.locks`), để va chạm hiếm xảy ra.
- Rủi ro chấp nhận: kẻ gian cầm token cũ và dùng đúng trong 30 giây quanh lúc người thật refresh thì không bị phát hiện.
Làm cùng #55 (theo dõi ở #52).

**Cách lấy lại token kế tiếp trong ân hạn (chủ dự án duyệt 22/10/2026).** DB chỉ lưu băm SHA-256 của RefreshToken, nên không dựng lại được token kế tiếp ở dạng gốc để trả cho tab gửi lại token cũ. Chọn: token kế tiếp **không ngẫu nhiên mà suy ra** `next = HMAC-SHA256(REFRESH_TOKEN_SECRET, token cũ)`; khi token cũ được dùng lại trong 30 giây, server tính lại `next`, đối chiếu băm với dòng kế tiếp trong DB rồi trả về. Không thêm cột, DB không bao giờ giữ token gốc. Không chọn: lưu token kế tiếp đã mã hoá trong 30 giây (thêm cột, migration, việc dọn và DB tạm giữ token); cấp token mới cùng chuỗi (trái quyết định "chuỗi không phân nhánh"). Cái giá: thêm biến môi trường bí mật `REFRESH_TOKEN_SECRET`; ai có cả token cũ lẫn khoá này mới tính được token kế tiếp. Token đầu chuỗi (lúc đăng nhập) vẫn ngẫu nhiên.

**Cookie `xom_rt` luôn `Secure`, kể cả khi chạy local (chủ dự án xác nhận 22/10/2026).** Giữ đúng 05 §2, không có ngoại lệ cho `APP_ENV=dev|test`; Chrome và Firefox coi `http://localhost` là ngữ cảnh an toàn nên vẫn nhận cookie. Gặp trình duyệt không nhận thì đề xuất lại.

**Các bổ sung spec ngày 18–19/10/2026 được duyệt (chủ dự án, 20/10/2026):** đổi tên gateway → world, game → world-view và lý do Mailer dùng HTTPS API (`2162278`); bảng `login_tokens`, `connection_tokens` và ngoại lệ cột cho world (`8b37d91`, trừ câu "cũng là phiên" đã bỏ); trang xác minh magic link phải bấm mới gửi token và toast tài khoản (`9e1e167`); `/auth/email/verify` trả `redirectPath` (`d8fb5cf`); luật lưu optimistic (`4dcc7af`); phiên bản API theo từng endpoint (`92f4313`); hai magic link cách nhau 60 giây (`b10f579`).

## Chat (đã chốt)

- **3 kênh: DM, zone, space. Bỏ chat "người ở gần".**
- Kênh zone: người nhận là người đang đứng trong zone theo vị trí server giữ; client **không gửi zoneId**. Vào zone thấy lịch sử 50 tin gần nhất trong 24 giờ. Zone private: chỉ người có quyền vào mới đọc được lịch sử.
- Tin zone và space hiện bong bóng trên đầu avatar 4 giây; ẩn ở mức toàn cảnh.
- File gửi trong chat lưu vào tủ tài liệu, thư mục "Từ chat".

## Tài liệu (đã chốt)

- **Tủ tài liệu** (cabinet) của space: vật phẩm có sẵn ở sảnh, miễn phí, không bán/xoá được, Owner/Admin di chuyển được. Mọi thành viên xem và tải lên; người tải lên xoá file của mình; Owner/Admin xoá mọi file. 1 GB/space, 25 MB/file; cấp xóm 3 trở lên: 3 GB (đề xuất).
- **Kệ tài liệu** (shelf) của zone: **gamification**. Mua bằng quỹ xóm 150 Xu, đặt trong zone; ai vào được zone thì xem được. Bước vào zone, thanh bên tự hiện kệ. Nâng cấp: cấp 1 = 20 file; cấp 2 (300 Xu) = 60 file + ghim 3 file lên tường zone; cấp 3 (600 Xu) = không giới hạn + chiếu một PDF lên máy chiếu của zone để cả nhóm xem cùng trang. Sprite kệ 4 trạng thái theo độ đầy (đề xuất).
- Thưởng: file được 3 người khác mở trong 7 ngày → người tải lên +5 Xu, tối đa 3 lần/tuần. "Cảm ơn" trên file tính như cảm ơn thường.
- Tải lên: API cấp presigned PUT tới R2 (5 phút), client báo xong, API kiểm tra kích thước thật rồi ghi bảng; tải xuống bằng URL GET ký ngắn hạn sau khi kiểm tra quyền. Chỉ nhận PDF, ảnh, docx/pptx/xlsx, txt/md, zip; kiểm tra đuôi + magic bytes. Phục vụ từ `files.xom.app`, `Content-Disposition: attachment` trừ PDF và ảnh. Báo cáo file; xoá mềm 30 ngày. Quét virus sau beta qua port FileScanner.

## Tập trung, nhịp chung (đã chốt hướng)

- Đơn vị là **phiên tập trung** độ dài tự do; Pomodoro chỉ là một nhịp (`free`, `25_5`, `50_10`).
- **Không đo input, không bắt tab phải hiện.** Hỏi thăm ~60 phút một lần ("Vẫn đang tập trung chứ?"), trả lời bằng một phím hoặc từ thông báo; không trả lời trong 10 phút thì phiên kết thúc ở lần trả lời gần nhất, không mất phần trước.
- Thưởng theo phút: 1 Xu / 5 phút; sau 3 giờ/ngày thì giảm dần; có trần ngày (đề xuất). Dừng giữa chừng vẫn giữ phần đã có.
- **Nhịp chung của zone**: ai trong zone cũng bật được (25/5 hoặc 50/10); server giữ mốc bắt đầu, client tự tính; người vào zone thấy "Phòng đang theo nhịp 50/10, còn 23 phút" và tự chọn nhập hay không; vào giữa chừng thì nhập chu kỳ đang chạy, tính từ lúc vào. Giờ nghỉ: tự mở mic cho người đã nhập nhịp (nếu họ bật tuỳ chọn).

## Kiếm Xu (bảng mới, đề xuất)

| Nguồn | Xu | Giới hạn |
|---|---|---|
| Phiên tập trung | 1 / 5 phút | giảm dần sau 3 giờ/ngày, trần ngày |
| Tụ họp (≥ 3 người cùng zone ≥ 30 phút, làm gì cũng được) | +15 mỗi người | 3 lần/ngày |
| Được cảm ơn | 3 | nhận 10, cho 5 lượt/ngày; hai người cùng ở một zone trong 5 phút gần đây |
| Đóng góp bảng trắng/ghi chú trong một tụ họp | 5 | 1 lần/tụ họp |
| File chia sẻ được 3 người khác mở | 5 | 3 lần/tuần |
| Tổ chức sự kiện có ≥ 5 người có mặt | 30 | 2 lần/tuần |
| Đến sự kiện đúng giờ | 5 | |
| Giữ chuỗi | +5 → +20 | tăng theo độ dài; điều kiện: ≥ 25 phút tập trung hoặc tụ họp trong ngày |
| Nhiệm vụ tuần / công trình | 50–300 | theo nhiệm vụ |

- 20% mỗi lần nhận tự vào quỹ xóm; phần còn lại thành viên tự quyết góp thêm. XP đi kèm, không tiêu được. Xu cá nhân không chuyển cho người khác. Không mua Xu bằng tiền.
- Mọi phần thưởng do server tính (worker đọc EventBus). Chống gian: trần ngày, giảm dần, idempotencyKey, Turnstile khi đăng ký, tài khoản < 3 ngày có trần thấp hơn, quỹ chỉ tiêu cho đồ của space, món > 500 Xu cần bình chọn quá nửa thành viên, "Sổ quỹ" công khai cho thành viên.

## Gamification khác

- Cửa hàng (giá đề xuất): chậu cây/thảm/tranh/đèn 30–80 (P0); radio lofi 120 (P1, nhạc nền đồng bộ, đứng gần nghe to hơn); bảng danh vọng 250 (P1, **không xếp hạng theo giờ học**, đổi thành "ai được cảm ơn nhiều, ai tổ chức sự kiện"); máy chiếu 300 (P1, track chia sẻ màn hình thành texture trên tường); kệ tài liệu 150 (P0); linh vật (mèo) 400 (P2); máy quay 600 + 50/giờ (P2, Egress → R2, đèn REC, chỉ ghi khi tất cả đồng ý; phương án rẻ: timelapse bảng trắng); khu mới 1.000–2.000 (P0).
- Cấp xóm theo tổng Xu từng góp: 1 (0: 12 ô đặt đồ, 1 bảng trắng), 2 (1.500: 24 ô, đổi màu tường/sàn, emote riêng), 3 (5.000: 40 ô, khu mới thứ 2, link đẹp `xom.app/<slug>`), 4 (12.000: "Xóm nổi bật", sân khấu 100 người).
- Area: map vẽ sẵn mọi khu; khu khoá phủ "công trường" + thanh tiến độ; world có tường chặn ở cửa khu khoá; mở khoá → `area:unlocked`, pháo hoa cho cả space.
- Công trình (Build): mở một area bằng Xu + hỗn hợp đóng góp (ví dụ số giờ tập trung, số ghi chú chung, số tụ họp ≥ 4 người).
- Giữ: chuỗi + phiếu nghỉ (1/tuần) (chuỗi đôi và nhiệm vụ cặp đã bỏ 23/10/2026, xem mục cuối), vườn (cây mỗi phiên tập trung ≥ 25 phút; **không** héo khi rời tab, chỉ héo khi tự dừng sớm hoặc không trả lời hỏi thăm), sao xóm (tiện ích + cảnh quan), sổ lưu bút, linh vật, recap + thẻ chia sẻ, Xóm Wrapped.
- **Bỏ**: Boss mùa thi, Đoàn tàu học, Bức tường pixel, chat người ở gần, Pomodoro làm đơn vị tính.
- Nguyên tắc: hợp tác trước cạnh tranh sau (không bảng xếp hạng cá nhân toàn hệ thống); tính năng cốt lõi luôn miễn phí, Xu chỉ mở tiện ích/trải nghiệm/trang trí; không tiền thật; riêng tư (đo tập trung bằng camera chỉ là tuỳ chọn tự bật, chỉ lưu số giây); lỡ một ngày không bị phạt nặng.

## Lịch (mới, đã chốt hướng)

- Mỗi space có sẵn **tấm lịch** (SpaceItem `calendar`) treo ở sảnh, miễn phí.
- Sự kiện (Meetup): tên, giờ bắt đầu/kết thúc, lặp lại (RRULE), loại (họp/làm việc/giải trí/khác), zone tổ chức, mô tả; tuỳ chọn giữ chỗ zone (zone hiện "Đang có lịch: …"; sự kiện riêng thì chỉ người được mời vào).
- Trả lời Tham gia/Có thể/Không; nhắc trước 10 phút với nút "Đi tới" (avatar tự đi tới zone); bình luận dưới sự kiện.
- Khi diễn ra: biển trên bản đồ (thấy cả ở mức toàn cảnh); có thể tự bật nhịp chung, tự mở một ghi chú làm biên bản.
- Sau: biên bản, file đính kèm (liên kết kệ của zone), danh sách có mặt thật (từ zone_visits).
- Link `.ics` riêng cho mỗi user để thêm vào Google/Apple Calendar (một chiều).
- Thưởng: host +30 khi ≥ 5 người có mặt (2/tuần); đến đúng giờ +5.

## Thẩm mỹ (đã chốt hướng)

- **Thế giới**: nhìn từ trên xuống nhưng **nghiêng theo chiều dọc (kiểu 3/4, top-down oblique)** để thấy mặt trước đồ vật và nhân vật. Map vẫn là lưới orthogonal của Tiled (không isometric). Ô 32 px là mặc định trong docs hiện tại; người làm spec art cần đề xuất và lập luận (pixel art hay không, kích thước ô, kích thước nhân vật).
- **Nhân vật**: **ghép từng lớp** (body, skin, eyes, hair, top, bottom, shoes, accessory); đồ mặc mua bằng Xu là một lớp. Spritesheet 4 hướng.
- **Giao diện**: **hiện đại, tinh tế, tham khảo https://cap.so/home**. Docs hiện tại dùng tông ấm (kem, đỏ gạch, xanh lá, vàng); đó là tông của tài liệu, không bắt buộc cho sản phẩm.

## Đối chiếu chéo contract (17/10/2026, do điều phối chốt; đổi được nếu chủ dự án muốn)

- **Hướng đồ vật**: `dir` (`up`/`down`/`left`/`right`), không dùng `rotation` số. Khớp góc nhìn 3/4 và hướng của avatar.
- **Kho xóm**: đồ đã cất có `stored = true`, `tx`/`ty` null (DB: `stored_at`). Mua mà không chọn chỗ đặt thì món vào kho. Đồ có sẵn (`builtin`) không cất được. Migration `0004_item_storage`.
- **Nhiệm vụ và công trình**: không có bước "nhận thưởng"; worker tự trao thưởng / mở khu khi đủ mục tiêu. Góp Xu cho công trình qua `POST /v1/quests/:questId/contributions` (`source: self | fund`), api phát `build.contributed`. `QUEST_STATES` bỏ `claimed`.
- **Cảm ơn** chỉ qua realtime `thanks:send` (cần biết hai người vừa cùng zone); bỏ REST `/spaces/:spaceId/thanks`.
- **Ai ghi bảng**: `space_areas` → worker; `thanks` → world; `reports`, `space_bans`, `push_subscriptions` → api. Ngoại lệ cấp cột: `notifications.read_at` (api), `space_items.state` (world).
- **Màu**: nhấn indigo `#3D53D3`; ổ khoá phòng đất nung `#B04520` (đỏ dành cho bận, lỗi, REC). Thế giới dùng cùng token với UI.
- **Tên mẫu xóm**: `team_office`, `club_house`, `class_hall`, `cozy_house`; ví dụ trong tài liệu dùng `team_office`.

## Ngày theo múi giờ, bỏ chuỗi đôi và nhiệm vụ cặp (chủ dự án chốt 23/10/2026)

- **Bản đầu**: mọi "ngày" và "tuần" của luật tính theo `Asia/Ho_Chi_Minh`; `UserSettings.timeZone` chỉ để hiển thị. **Đổi thành**: luật cá nhân (trần Xu/ngày, giới hạn lần/ngày, chuỗi, phiếu nghỉ, biểu giá phút tập trung, thưởng tụ họp, nhiệm vụ `user`) theo múi giờ hiệu lực của user; luật của cả xóm (nhiệm vụ `space`, công trình, thống kê) theo `spaces.timezone`. Chi tiết: 02 §6.5.
- **User**: tự đổi, không tự theo thiết bị; tối đa 1 lần/ngày; hiệu lực từ 00:00 kế tiếp; banner gợi ý khi múi giờ thiết bị khác cài đặt. Lý do không tự đổi theo thiết bị: đổi múi giờ liên tục để mở trần ngày nhiều lần; server không kiểm chứng được múi giờ do máy khách báo. Cái giá: người đi xa phải tự đổi (banner giảm nhẹ).
- **Xóm**: có `spaces.timezone`, mặc định là múi giờ của người tạo, owner đổi được với cùng giới hạn và quy tắc hiệu lực (không lấy theo múi giờ chủ xóm mỗi lúc).
- **Tụ họp**: ngày thưởng, trần ngày và "3/ngày" theo múi giờ của **người nhận**, để mọi trần ngày của một user dùng cùng một mốc ngày.
- **Lý do chung**: người dùng ngoài giờ VN có "ngày" lệch giờ nên trần và chuỗi tính sai trải nghiệm. Tham khảo sản phẩm khác (Duolingo, Anki, Habitica, Focusmate): phần lớn dùng múi giờ của người dùng; nguồn là bài của người dùng/blog, không phải tài liệu chính thức. Cái giá: phải dùng thư viện múi giờ (ngày chuyển giờ mùa hè dài 23/25 giờ), worker lập lịch theo múi giờ (nạp phiếu nghỉ, nhắc chuỗi).
- **Bỏ** chuỗi đôi (`streaks.kind = pair`) và nhiệm vụ cặp (`quests.scope = pair`, `kind = pair`). Lý do: chuỗi đôi lệch múi giờ khó định nghĩa và không có chuẩn chung; giao diện chọn cặp, nhiều cặp phức tạp so với một xóm toàn tương tác chung. Thay bằng nhiệm vụ cá nhân và nhiệm vụ cả xóm. Sửa dòng "Giữ: chuỗi + chuỗi đôi + ... nhiệm vụ cặp" ở mục Gamification khác: chỉ còn chuỗi cá nhân + phiếu nghỉ, nhiệm vụ cá nhân và nhiệm vụ xóm.
- **Thưởng nhiệm vụ xóm**: chia cho từng người tham gia (ví cá nhân), không vào quỹ như bản đầu. "Tham gia" = có đóng góp tiến độ > 0 trong kỳ của nhiệm vụ; không tham gia thì không có thưởng. Cần bảng `quest_participants` (đề xuất).

## Vào xóm và zone private (chủ dự án chốt 23/10/2026)

- **Hai trục**: `visibility` (`public`/`unlisted`/`private`, ai thấy xóm) và `joinPolicy` (`open`/`approval`, vào thế nào, chỉ với `public`/`unlisted`). Bản đầu F-ADM-03 chỉ ghi "duyệt người xin tham gia xóm" không gắn vào đâu, còn `joinSpace` chỉ có tự vào. Lời mời cho vào thẳng, dùng được ở cả ba loại `visibility`. Giữ tên `unlisted` (thuật ngữ quen; nhãn giao diện "Chỉ ai có link"); không dùng `protected` vì trộn hai việc (ai thấy / vào thế nào). Luồng xin/duyệt cần thiết kế riêng (issue).
- **`maxMembers`** của mẫu = tổng số thành viên tối đa của xóm, mặc định 50 cho cả bốn mẫu (đề xuất, chưa có số đo). Số người cùng lúc trong bản đồ do world giới hạn riêng. `previewKey` = ảnh tĩnh của web, ảnh tạm đến khi có đồ hoạ.
- **Hoãn zone `private` và `zone_access`** (bản đầu: Owner/Admin chọn danh sách người được vào, đổi quyền hiệu lực ≤ 2 s, người đang trong zone bị đưa ra cửa). Lý do: khoá phòng (ai đang trong phòng đóng cửa, người ngoài Xin vào) và sự kiện riêng có giữ chỗ zone đã phủ phần lớn nhu cầu họp riêng; danh sách cố định tốn bảng, màn hình quản lý và đồng bộ với world. Giai đoạn này mọi zone `open` với mọi thành viên. Giữ bảng `zone_access`, enum `privacy` và contract, đánh dấu hoãn; không cài `GET/PUT /zones/:zoneId/access` và không cho đặt `private`. Nếu làm lại: không đưa người đang ở trong zone ra khi đổi quyền, và người ngoài danh sách được bấm Xin vào (đề xuất đã bàn, chưa duyệt).

## Bus sự kiện: giữ theo tuổi, backoff khi giao lại, dead-letter (chủ dự án chốt 24/10/2026)

- **Bản đầu**: stream `bus:activity` cắt theo số lượng (`MAXLEN ~ 10 000` trong adapter; `06-data.md` ghi `~ 100000`); event lỗi giao lại cố định mỗi 30 giây, vô hạn lần.
- **Đổi thành**:
  - Giữ event theo **tuổi 7 ngày** (`XADD … MINID ~`) kèm **trần an toàn 500 000 entry** (xấp xỉ, `XTRIM MAXLEN ~` khi `XLEN` vượt) và **cảnh báo** khi chạm trần. Cả hai là tuỳ chọn có mặc định.
  - Giao lại theo **exponential backoff + full jitter**, nền 30 giây, trần 10 phút: chờ ngẫu nhiên 0..min(10 phút, 30 giây × 2^n), n = số lần giao đã xảy ra - 1.
  - Tối đa **5 lần giao** (lần đầu + 4 lần lại), lần thứ 5 vẫn lỗi thì chuyển sang stream **`<stream>:dead`** (`bus:activity:dead`) kèm lỗi, số lần giao, thời điểm, rồi ack ở stream chính. Áp cả cho payload hỏng.
  - Công thức backoff là **một hàm dùng chung** `fullJitterDelay` ở `packages/core/src/rules/backoff.ts`; web (nối lại WebSocket, nền 500 ms, trần 30 giây) và adapter Redis cùng gọi.
- **Lý do**: worker chậm hoặc ngừng một thời gian không được làm mất im lặng event thưởng (cắt theo số lượng có thể bỏ event chưa xử lý, còn theo tuổi thì chỉ bỏ khi đã quá 7 ngày; trần là lưới an toàn bộ nhớ và có cảnh báo); event hỏng không được giao lại mãi (chặn tài nguyên, che lỗi thật) mà phải để lại chỗ con người xem; công thức backoff chỉ có một nguồn thay vì mỗi nơi tự viết.
- **Cái giá**: stream lớn hơn (7 ngày event nằm lại); consumer chết giữa lúc xử lý thì event chỉ được giành lại sau tối đa 10 phút (vì ngưỡng idle của `XAUTOCLAIM` chung bằng trần backoff); event vào `:dead` cần người xem và xử lý tay.

## Luồng xin/duyệt tham gia xóm `approval` (chủ dự án chốt 24/10/2026)

Thiết kế đề xuất ở issue #124 (Bảo), duyệt như sau.

- **Thực thể**: `JoinRequest` (bảng `join_requests`, API ghi), trạng thái `pending | approved | rejected | cancelled`; mỗi cặp xóm/người chỉ một yêu cầu `pending`. Yêu cầu kết thúc vì người xin vào được bằng đường khác (lời mời, xóm đã đổi `open`, tự vào) thì chuyển `cancelled` (chủ dự án chốt, không cần xác nhận thêm).
- **Endpoint xin riêng** (bản đầu của #124: gộp vào `joinSpace`, trả `Member`/201 hoặc `JoinRequest`/202). **Đổi thành**: `joinSpace` giữ nguyên, luôn trả `Member`/201; xóm `approval` gọi `joinSpace` thì 403. Người xin dùng thao tác mới `createJoinRequest` (`POST /spaces/:spaceId/join-requests`, tên do chủ dự án duyệt; Bảo chốt chi tiết trong PR contract). Lý do: không đổi kiểu trả về của `joinSpace`, không phải mở rộng bộ sinh contract cho "một thao tác, hai kiểu trả lời", client cũ không gặp mã 202 lạ. Các thao tác còn lại theo đề xuất: `listJoinRequests`, `getMyJoinRequest`, `resolveJoinRequest`, `cancelJoinRequest`.
- **Gửi lại và giới hạn** (đề xuất của Bảo, chủ dự án chấp nhận cho bản đầu): bị từ chối thì chờ 24 giờ mới gửi lại; tối đa 5 yêu cầu mới mỗi phút mỗi người; yêu cầu **không tự hết hạn**; không lưu lý do từ chối. Giao diện người xin hiện thời gian đã chờ ("đã gửi N ngày trước") và nút Huỷ để họ tự quyết; không cần cột mới.
- **Yêu cầu đang chờ khi có thay đổi**: người xin nhận lời mời hợp lệ hoặc xóm đổi sang `open` và họ tự vào thì yêu cầu kết thúc cùng giao dịch; bị ban, xóm chuyển `private` hoặc bị xoá thì `cancelled`; **không tự chấp nhận hàng loạt** khi chuyển sang `open` (đổi policy không là đồng ý với từng người đang chờ).
- **Giới hạn 50 thành viên** (`Template.maxMembers`): tính mọi vai trò (owner, admin, member, guest) và áp cho mọi đường vào (tự vào, lời mời, duyệt); đầy thì 409 `quota_exceeded` (duyệt khi đầy: yêu cầu vẫn `pending`).
- **Việc theo sau**: PR contract riêng (Bảo) merge trước code; thêm các thao tác vào `05-api.md` §8, enum/thông báo `join.requested`, `join.resolved` vào glossary và protocol cùng PR đó.

## Múi giờ của xóm đang có (chủ dự án chốt 24/10/2026)

- **Câu hỏi**: sau khi thêm `spaces.timezone` (nullable lúc đầu để merge contract trước producer), xóm đã tạo từ trước có giá trị `null`.
- **Chốt**: PR producer điền xóm cũ bằng múi giờ hiệu lực của chủ xóm (`UserSettings.timeZone` của owner); owner chưa có múi giờ thì `Asia/Ho_Chi_Minh`. Xóm tạo mới lấy múi giờ hiệu lực của người tạo như đã chốt ở mục "Ngày theo múi giờ…". Chỉ bật tính năng múi giờ sau khi mọi xóm đã được điền.
- **Lý do**: gần nhất với chủ xóm thật; không áp một múi giờ cố định sai cho chủ xóm ở nước khác.

## World nhận `member.left` qua nhóm đọc riêng từng instance (chủ dự án giao quyền quyết chi tiết, 24/10/2026)

- **Bản đầu** (`04-realtime.md` §13): consumer group theo app (`worker`, `world`).
- **Đổi thành**: `worker` giữ một nhóm chung (các consumer chia việc); world dùng nhóm `world:<tên instance>`, mỗi instance một nhóm, để mọi instance đều nhận mọi `member.left` và tự đóng connection của mình (người bị mời ra/cấm bị đưa ra ≤ 2 giây, spec/01 §4.11).
- **Lý do**: trong cùng một nhóm mỗi event chỉ tới một consumer, nên một nhóm `world` chung sẽ làm các instance world còn lại không biết. Vòng kiểm tra thành viên 30 giây vẫn là lưới an toàn.
- **Cái giá**: instance đổi tên hoặc bỏ đi để lại nhóm mồ côi trong Redis (chưa có job dọn); mỗi instance mới đọc lại stream từ đầu một lần (lọc theo loại event, bỏ `member.left` cũ hơn 60 giây).

## Phạm vi bản đầu (v1): vòng cốt lõi trước, chuyên sâu để sau (chủ dự án chốt 24/10/2026)

- **Bản gốc**: làm xong toàn bộ 51 P0 mới tới beta (`01-product.md` §7, S0–S4).
- **Đổi thành**: bản đầu chỉ gồm 27 P0 thuộc vòng cốt lõi (đi lại, thấy nhau, chat, gọi, bảng trắng, tài liệu, tập trung); 24 P0 còn lại làm ở các bản sau. Danh sách đầy đủ ở `01-product.md` §4.15. Chủ dự án chọn phương án hẹp hơn đề xuất ban đầu: **dời cả kinh tế (ECO-01–06) và gamification P0 (GAM-01–03) sang bản sau**.
- **Lý do**: làm trọn từng mảng khiến lâu ra sản phẩm chạy được; vòng cốt lõi nối được với nhau sớm thì thấy hình hài và sửa hướng sớm.
- **Giữ nguyên**: ưu tiên P0/P1/P2 của từng tính năng và tiêu chí nghiệm thu; mọi thứ đã làm rồi mà thuộc bản sau vẫn giữ trong code (chưa nối giao diện). Đó là lịch làm, không phải bỏ tính năng.
- **Tác động đang mở**: PR contract `JoinRequest` (#134), phần còn lại của #113 (#133) và các issue ví, quỹ, cửa hàng (#106–#108) tạm dừng cho tới bản sau; thiết kế #124 vẫn giữ.
- **Cái giá**: v1 chưa có động lực quay lại (Xu, quỹ, công trình); lộ trình S3–S5 không còn đúng lịch.

## Avatar bản đầu: idle 6 khung, chưa làm ngồi và vẫy tay (chủ dự án chốt 02/11/2026)

- **Bản gốc** (`13-avatar.md` §2–§3): `idle` 4 khung/hướng, bob `[0, 0, 1, 1]`; `sit` 2 khung và `wave` 4 khung đều có trong sheet.
- **Đổi thành**: `idle` dùng đủ 6 khung/hướng của sheet LimeZu (cột 0–5 của hàng 0–3), bob `[1, 1, 0, 0, 1, 1]` (đo từ đỉnh đầu 7,7,6,6,7,7 sau khi đổi dáng); `sit` và `wave` để bản sau, hàng 8–12 của sheet vẫn giữ nhưng để trống (`TODO(spec/13 §2)`).
- **Lý do**: khung idle của LimeZu có sẵn 6 khung, dùng đủ thì khớp với sheet gốc và với bản sửa tay trong Sprite Lab; LimeZu không có sprite vẫy tay, ngồi chưa cần ở vòng cốt lõi.
- **Cái giá**: chưa có code build/vẽ avatar nào ngoài công cụ thiết kế (`design/avatar-*.html`, đã theo 6 khung), nên chưa phải sửa gì khác. Tốc độ idle vẫn 4 khung/giây nên một vòng lặp dài hơn (1,5 giây).
- **Chưa quyết**: màu viền (`#3a3a50` trong công cụ so với `#2a2433` trong spec).

## Avatar: một lớp áo gộp, xuất sẵn PNG từng biến thể màu (chủ dự án chốt 03/11/2026)

- **Bản gốc** (`13-avatar.md` §4–§5, §9): lớp `top`/`bottom`/`shoes` riêng, `eyes` và `hair -back` có file riêng, đổi màu lúc chạy bằng palette swap từ màu khoá, một file mỗi kiểu; viền ngoài `#2a2433`.
- **Đổi thành**:
  1. Một lớp `outfit` gộp áo + quần + giày (một món = một bộ, 12 kiểu bật trong `design/outfits.json`). `top`/`bottom`/`shoes` không còn là lớp riêng ở v1.
  2. Mắt nằm sẵn trong lớp `body` (`body-01..03`); không có `-back` cho tóc ở v1.
  3. Xuất sẵn **mỗi biến thể màu một PNG** (`assets-private/avatars/<layer>/<kiểu>-<màu>.png`, 96×416; bản ×2 ở `avatars-build/`, 192×832), không đổi màu lúc chạy. Bảng màu từng món lấy từ `design/palettes/*.json` (mã nghĩa pixel).
  4. Hàng `right` để trống, lúc ghép lật từ hàng `left` (đúng §3 `mirrorRight`). Chỉ dùng hàng idle (hàng 1) và walk (hàng 2) của LimeZu.
  5. Viền ngoài đều `#3a3a50` (mã `000`), khớp §10; `#2a2433` ở §4 mục 4 bỏ.
- **Lý do**: áo LimeZu mỗi kiểu có nhiều chi tiết màu cố định nên 4 sắc khoá không đủ; tách 3 lớp thì phải vẽ lại khớp từng cặp. Xuất sẵn PNG đơn giản hơn lúc chạy và bảo đảm hình đúng như đã chỉnh tay.
- **Cái giá**: số file tăng (224 sheet gồm 3 thân, 53 áo và phần còn lại là tóc, mỗi sheet có hai cỡ); không còn đổi màu tự do, thêm màu là thêm file; mua/đổi từng lớp quần/giày riêng chưa có. Mọi món v1 giá 0 (kinh tế dời sang bản sau). `Look` đổi thành `{v:1, body, hair|null, outfit, accessory|null}` (mỗi phần `{itemKey, variant?}` đúng §6), tông da chọn bằng `body_01..03` (3 thân hiện có); `13-avatar.md` §3–§9 và glossary đã viết lại theo đó (03/11/2026). Contract (`LOOK_LAYERS`, `Look`, enum `look_layer`, catalog) đổi cùng đợt.

## `team_office`: khu 2 là Phòng sự kiện thay cho Phòng thuyết trình (chủ dự án chốt 03/11/2026)

- **Bản gốc** (`12-world.md` §8.1): `area:studio` "Phòng thuyết trình", `zone:studio` stage · 40.
- **Đổi thành**: `area:event-hall` "Phòng sự kiện", `zone:event-hall` stage · 50, để tổ chức sự kiện (workshop, buổi chia sẻ, họp toàn xóm) với quy mô lớn hơn các phòng họp (10 và 6 người). Giá 2.000 Xu và điều kiện cấp xóm 3 giữ nguyên.
- **Lý do**: chủ dự án muốn một khu dành cho sự kiện, đông người hơn phòng họp; 50 là mức tối đa của sân khấu (F-WLD-13) và bằng `Template.maxMembers` nên cả xóm vào vừa.
- **Cái giá**: tên khoá `studio` đổi thành `event-hall`; chưa có code hay seed nào dùng khoá cũ. Ghi nhận: F-WLD-13 và `12-world.md` §9 nói sân khấu tới 100 người ở cấp 4, trong khi `maxMembers` là 50 (tổng thành viên mọi vai trò); chưa quyết, cần chủ dự án xem lại.

## `team_office`: khu 1 là Vườn thư giãn thay cho Sân thượng (chủ dự án chốt 03/11/2026)

- **Bản gốc** (`12-world.md` §8.1): `area:terrace` "Sân thượng" (giải trí), `zone:terrace-lounge` talk · 12.
- **Đổi thành**: `area:garden` "Vườn thư giãn", `zone:garden` talk · 12. Giá 1.000 Xu giữ nguyên.
- **Lý do**: chủ dự án chọn tên và ý tưởng vườn để khác chức năng các phòng đã có (họp, tập trung, cà phê).
- **Cái giá**: khoá `terrace` và `terrace-lounge` đổi; chưa có code hay seed dùng khoá cũ. Bản `friends_house` (`area:rooftop`) không đổi.

## Trạng thái của spec thế giới: bản nháp viết trước khi có asset (chủ dự án chốt 04/11/2026)

- **Điều chốt**: các spec về thế giới (`12-world.md`, phần thế giới trong `04-realtime.md`) và catalog `packages/core/src/catalog/items.ts` (`footprint`, `walkable`, `placement`) được viết **lúc chưa có asset thật**. Chúng là **bản nháp tốt nhất lúc đó, không phải chân lý**. Khi asset và dữ liệu thật (bộ LimeZu, các đồ chủ dự án đã đặt trong `design/`) lệch với chúng, **dựa vào những gì đang có**, không làm theo chữ của spec một cách máy móc.
- **Cách xử lý khi lệch**: nêu chỗ lệch kèm bằng chứng từ asset/dữ liệu thật, đề xuất sửa cho chủ dự án duyệt, rồi ghi vào file này. Luật cũ vẫn giữ: **không sửa spec lặng lẽ cho khớp code** và không lệch spec mà không báo; khác ở chỗ spec thế giới không còn được coi là đích đúng tuyệt đối.
- **Lý do**: làm đúng chữ spec đã dẫn tới việc thiết kế va chạm theo `footprint` ô và `walkable`, trong khi đồ thật là các mảnh ghép nhiều ô, có đồ treo tường, đồ có chức năng.
- **Cái giá**: người đọc phải xem file này kèm spec để biết điều gì đã đổi. Mỗi lần đổi được ghi ở đây, nên không có thay đổi ngầm.

## Va chạm và vùng tương tác của thế giới (chủ dự án chốt 04/11/2026)

- **Bản gốc**: `12-world.md` §2.1 (tường bắc 3 hàng đều chặn), §4.3 (`collides` theo ô, `footprint` `"w,h"` theo ô), §7 (footprint của món), bảng số liệu (hộp va chạm nhân vật 20 × 12 px); `grid.json` mang bit chặn theo ô và footprint đồ.
- **Đổi thành**:
  1. **Nhân vật đi xuyên nhau**, không va chạm giữa người với người.
  2. **Hình va chạm tuỳ ý**: hình chữ nhật hoặc đa giác, đơn vị **px thế giới (32 px/ô)**, neo ở góc **đáy-trái** của đồ vật. Danh sách hình rỗng nghĩa là đi xuyên qua được (thảm, đồ treo tường).
  3. **Va chạm thuộc về đồ vật (`SpaceItem`), không thuộc về từng mảnh hình.** Một đồ vật gồm một hoặc nhiều mảnh hình (ví dụ bàn họp là 16 mảnh) và mang: danh sách mảnh, `collider[]` (chặn đường), `interact[]` (vùng tương tác, không chặn). Hình va chạm không phụ thuộc đồ thuộc loại nào.
  4. **Phân loại dùng tên có sẵn**: có chức năng hay trang trí là trường `function` (`null` = trang trí); có sẵn từ template hay mua là cờ `builtin`. Đồ chủ dự án đã đặt (145 vật) là `SpaceItem` có `builtin: true` (đúng bảng đổi tên của glossary: `map_objects` → `space_items` với `builtin: true`). Layer Tiled `decor` chỉ giữ cho phần hình trang trí thuần, không va chạm, không tương tác. **Không dùng `decor`, `prop`, `asset` để gọi đồ vật.**
  5. **Tường bám chân tường như đã vẽ**; bỏ ràng buộc "luôn 3 hàng chặn" của §2.1. Chiều cao tường chỉ là hình vẽ.
  6. **Hỗ trợ lọt khe**: lấn tối đa 6 px vào mép ô chắn thì tự đẩy nhẹ cho lọt cửa.
  7. **Không làm ngồi**: ghế là đồ trang trí hoặc đồ đi cùng, không có động tác ngồi, không có bit `SEAT`.
  8. **Vùng tương tác ở v1**: chỉ vẽ, lưu và vẽ debug; chưa chạy hành vi.
  9. **Hộp va chạm nhân vật 20 × 12 px là hằng số tạm**, chốt sau khi chủ dự án đi thử bằng thanh kéo trong prototype; con số cuối ghi lại kèm lý do.
  10. **Tổ chức theo registry**: tên loại (`COLLIDER_KINDS`, `INTERACT_KINDS`) đặt ở file riêng `packages/protocol/src/world/collision.ts` (**không** thêm vào `enums.ts`); mỗi loại va chạm một file trong `packages/core/src/sim/collider-kinds/`, đăng ký một dòng, kiểm bằng `satisfies Record<ColliderKind, …>`. `SpaceSim` chỉ nhận danh sách phẳng hình + cờ, không rẽ nhánh theo tên đồ.
  11. **Phạm vi v1**: chỉ đồ vật có sẵn của template. Đồ cửa hàng (`items.ts`) làm sau, và sẽ tham chiếu hình đã vẽ.
- **Lý do**: dữ liệu thật cho thấy 145 vật chỉ có 74 hình khác nhau, 133 vật là mảnh cắt từ một sheet không tên, và đồ ghép từ nhiều mảnh (hai bàn họp: 16 và 15 mảnh) nên `footprint` theo ô của từng mảnh không mô tả đúng va chạm. Có cả đồ có chức năng (bảng trắng, bảng đen, bảng ghim, kệ sách, máy tính) lẫn đồ trang trí.
- **Cái giá và việc chưa chốt**:
  - Tên mới cần vào `00-glossary.md` trong cùng PR đầu tiên: `collider`, `interact`, và tên cho "đồ ghép nhiều mảnh" (**chưa đặt**, chờ chủ dự án duyệt). Spec `12-world.md` §2.1, §4.3, §7 và bảng số liệu chưa được sửa; sửa trong PR `docs(spec)`.
  - `SpaceSim` hiện chỉ hiểu ô và hộp 20 × 12; hỗ trợ hình tuỳ ý ở server là PR riêng, nặng hơn phần vẽ.
  - Cần chốt cách đồ ghép nhiều mảnh lưu trong DB hay trong file dữ liệu template (chưa đọc kỹ `02-domain.md` về cột của `space_items`).
  - Chưa đối chiếu định dạng xuất của Tiled; sẽ làm trước khi chốt schema.
- **Đã loại**: `prop`/`props`, `asset` (glossary cấm cho món đồ); `ObjectDef` và `props.ts` (thêm danh mục thứ ba); dùng `decor` cho đồ có chức năng (sai nghĩa); gắn hình va chạm vào `items.ts` (trường viết trước khi có asset).

## Thứ tự che khuất của đồ vật (chủ dự án chốt 30/11/2026)

- **Bản gốc**: chưa có quy tắc; prototype tạm sắp theo đáy ô của từng mảnh, rồi thêm quy tắc "đứng bên cạnh thì vẽ nhân vật lên trên".
- **Đổi thành**: theo Godot. Mỗi đồ vật có `sortY` (đường sắp xếp, như `y_sort_origin`), mặc định tự tính từ đáy nhìn thấy thấp nhất của các mảnh, chỉnh tay được. `z` là lớp thô. Bỏ quy tắc "đứng bên cạnh".
- **Lý do**: quy tắc riêng tự đặt dễ sai với đồ có hình lạ; Godot cho nhà thiết kế quyền đặt đường sắp xếp từng đồ.
- **Cái giá**: tên `sortY` chưa vào `00-glossary.md`, chờ chủ dự án duyệt; phải vẽ tay đường này cho đồ nào tự tính chưa đẹp.

## Hộp va chạm nhân vật (chủ dự án chốt 30/11/2026)

- **Bản gốc**: hằng số tạm 20 × 12 px (mục "Va chạm và vùng tương tác", điểm 9).
- **Đổi thành**: **28 × 14 px** ở chân.
- **Lý do**: nhân vật rộng 32 px nên hộp 20 làm hình vẽ lấn khoảng 6 px mỗi bên vào đồ và bị che ngang; chủ dự án thử 28 và 32 trong prototype, chọn 28 × 14 vì đứng sát đồ không bị che mà vẫn còn lọt khe.
- **Cái giá**: hẹp hơn 32 px chỉ 4 px nên cửa 1 ô vẫn phải dựa vào luật lọt khe 6 px; cần thử lại khi có hình va chạm thật của tường và cửa.


## Hình tròn cho va chạm và vùng tương tác (chủ dự án chốt 30/11/2026)

- **Bản gốc**: mỗi hình chỉ là `rect` hoặc `poly`; hình tròn trong công cụ vẽ được lưu thành đa giác 24 điểm.
- **Đổi thành**: thêm loại `circle` (`x`, `y` là tâm, `r` là bán kính, px thế giới, gốc đáy-trái của đồ) cho cả `collider` và `interact`.
- **Lý do**: đa giác 24 điểm khó sửa (24 cặp số), bán kính lệch do làm tròn; hình tròn chỉ cần 3 số và kiểm tra "điểm trong hình" bằng khoảng cách.
- **Cái giá**: `packages/protocol`, `core` và `world` phải xử lý thêm một loại hình; với va chạm cần kiểm tra giao hình tròn với hộp chân nhân vật (28 × 14).

## Hình va chạm theo trạng thái, tường theo sprite, bản đồ gọn (chủ dự án chốt 30/11/2026)

- **Bản gốc**: `collider` là một danh sách hình; tường chặn theo ô; `team_office` cao 40 ô; cửa mở dùng cùng hình với cửa đóng.
- **Đổi thành**:
  1. `collider` là bản đồ trạng thái → hình, luôn có `default`; trạng thái thiếu hình thì dùng `default` (không dùng cờ `openable`). v1 chỉ có `open`, dùng cho cửa.
  2. Mỗi ô tường là một đồ vật; ô có ảnh giống nhau là cùng loại và dùng chung hình và `sortY`.
  3. Cửa mở khi chân nhân vật nằm trong `interact`.
  4. `team_office` thu từ 60 × 40 xuống 60 × 35 ô (bỏ 5 hàng trống, giữ nguyên bố cục); vẫn nằm trong khoảng 50–80 × 35–50 của spec.
- **Lý do**: cửa mở phải có lối đi nhưng khung cửa vẫn chặn; tường ngoài mỏng hơn tường giữa hai phòng nên không thể dùng chung một hình; đi dọc bản đồ quá lâu.
- **Cái giá**: phải đăng ký tên trạng thái một chỗ; `SpaceSim` phải biết chọn hình theo trạng thái; dữ liệu đã đặt trên bản 60 × 40 phải dời hàng theo bản đồ cắt.
- **Tên đã chốt (chủ dự án duyệt 30/11/2026)**: `collider`, `interact`, `sortY`, `circle`; trạng thái chỉ có `open` ở v1.
- **Chưa chốt**: tên cho đồ ghép nhiều mảnh, nơi lưu dữ liệu hình (file template hay DB). Kiểu kích hoạt vùng tương tác đã chốt 02/12/2026 (mục dưới).

## Kiểu kích hoạt vùng tương tác (chủ dự án chốt 02/12/2026)

- **Người quyết**: chủ dự án, ngày 02/12/2026: "chốt interact auto và press".
- **Bản gốc**: chưa chốt kiểu kích hoạt vùng tương tác (`auto`/`press`).
- **Đổi thành**: mỗi đồ vật có trường `trigger` cho các `interact` của nó, hai giá trị, mặc định `auto`:
  1. `auto`: có hiệu lực khi chân nhân vật nằm trong vùng (hành vi cửa hiện nay: mở khi chân nằm trong `interact`, đóng khi ra ngoài).
  2. `press`: có hiệu lực khi chân nhân vật nằm trong vùng **và** người chơi bấm phím tương tác.
- **Lý do**: cửa cần `auto` ngay bây giờ; `press` cần cho các tương tác về sau như ngồi hoặc mở đồ.
- **Cái giá**: phải thêm một message realtime mới (spec/04) trước khi `press` chạy được; tới lúc đó `SpaceSim` bỏ qua cửa `press` (không tự mở).

## Nguồn dữ liệu vẽ của team_office v1: công cụ design/ thay Tiled (chủ dự án chốt 02/12/2026)

- **Người quyết**: chủ dự án, ngày 02/12/2026: "chốt A và 4 PR".
- **Bản gốc**: spec/12 §4.1 và §4.7: map vẽ bằng Tiled (`map.tmj`), xuất `map.json`, `maps:build` sinh `grid.json` cho `SpaceSim`.
- **Đổi thành**: với `team_office` ở v1, dữ liệu vẽ lấy từ các file đã vẽ bằng công cụ trong `design/` (`world-layout.team_office.compact.json`, `collision.team_office.json`). Một script (`bun run maps:build`, ở `packages/world-view/scripts`) đọc chúng và sinh `render.json` cho `world-view`. Dữ liệu cho `SpaceSim` vẫn do `packages/core/src/sim/maps/team-office.data.ts` (sinh từ cùng file design, theo #141). Các mẫu khác chưa có map nên chưa bị ảnh hưởng; khi vẽ chúng, chọn lại giữa Tiled và công cụ design/.
- **Lý do**: `team_office` đã vẽ xong trong công cụ design/ (bố cục, hình va chạm); dựng lại trong Tiled mất công mà không thêm tính năng cho bản đầu.
- **Cái giá**: tạm thời có hai đường dữ liệu bản đồ (design/ và Tiled trong spec); `maps:build` phải đọc định dạng JSON của design/; nơi lưu chính thức của dữ liệu hình vẽ vẫn chưa chốt.
- **Kế hoạch dựng `world-view`** (cũng chốt 02/12/2026): 4 PR theo thứ tự: (1) package, `assets:build`, thay `map-canvas`: sàn, tường, zone, camera; (2) đồ vật theo `sortY`, bóng, cửa theo trạng thái, lớp phủ debug va chạm; (3) nhân vật ghép lớp, tên và bong bóng chat; (4) lớp `over`, vùng che khuất, zoom theo preset.

## Di chuyển theo tick: input gắn số tick, lập lịch tick bù trôi (chủ dự án chốt 02/12/2026)

- **Người quyết**: chủ dự án, ngày 02/12/2026: "Chọn C, viết đề xuất sửa spec/04 đi sau đó triển khai". C là cơ chế gắn số tick cho input, chọn sau khi thử trên trang mô phỏng so với giữ nguyên, hàng đợi một input mỗi tick và chỉ làm mượt phía client.
- **Bản gốc** (spec/04 §3): `avatar:move {seq, dx, dy, dir?}`; server xếp hàng input, mỗi tick áp tối đa 2 input rồi bước một lần; hạn ý định 300 ms (`INTENT_TTL_MS`); delta mang `seq` để client đối soát; ping 15 giây một lần; tick hẹn bằng chu kỳ cố định.
- **Đổi thành**:
  1. `avatar:move {tick, dx, dy, dir?}`: `tick` là tick server mà input nhắm tới. Bỏ `seq` ở `avatar:move`, ở tuple của `avatars:delta` và ở `self.lastSeq` của snapshot; xác nhận bằng `tick` của `avatars:delta`. Tăng `PROTOCOL_VERSION`.
  2. Server giữ bộ đệm input theo tick; mỗi tick mỗi avatar bước đúng một lần. Input trễ bị bỏ và đếm vào `late`; hạn ý định tính theo tick (`INTENT_TTL_TICKS` = 4, ≈ 267 ms, không vượt 300 ms cũ); bỏ luật "tối đa 2 input mỗi tick".
  3. Client đồng bộ đồng hồ bằng ping mỗi 1 giây (trước là 15 giây; bảng message của spec đã ghi 1/giây), chạy trước server `lead` tick (tự chỉnh theo `late` và `slackMs` trong `connection:pong`), đối soát theo `tick`.
  4. Server hẹn tick bù trôi: tick n chạy lúc `giờ_bắt_đầu + n × TICK_MS`.
- **Lý do**: server gộp input rồi bước một lần, còn client replay mỗi input một bước, nên hai bên đếm khác đơn vị và lệch khi input dồn lại (nhân vật trượt ngược lúc dừng, đi quá). Gắn tick cho input làm cả hai bên đếm cùng một đơn vị. `setInterval` trễ cộng dồn nên tick thật chậm hơn 15 Hz.
- **Cái giá**: phá vỡ contract (message, delta, snapshot); input trễ hơn `lead` bị bỏ (một lần bấm ngắn có thể mất; client tăng `lead` để giảm); client phải đồng bộ đồng hồ và giữ trạng thái `lead`; ping dày hơn 15 lần; tắt tab thì timer chậm nên phải đồng bộ lại khi quay về.
- **Chưa kiểm**: mọi số so sánh trước đó là mô phỏng đơn giản, chưa đo trên code thật. `TICK_HZ` giữ 15 (đổi sang tần số khác thay đổi cả §3).

## Tốc độ đi của avatar: 5 ô/giây = 160 px/giây (chủ dự án chốt 02/12/2026)

- **Người quyết**: chủ dự án, ngày 02/12/2026: "ok, đổi 160 đi".
- **Bản gốc** (spec/04 §3): 4 ô/giây = 128 px/giây (đề xuất; chéo chuẩn hoá), tức mỗi tick 128 / 15 px.
- **Đổi thành**: 5 ô/giây = 160 px/giây (đề xuất; chéo chuẩn hoá), tức mỗi tick 160 / 15 px (≈ 10,67 px).
- **Lý do**: chủ dự án chọn tốc độ 160 khi chỉnh nhân vật trong công cụ design/ (`hitbox.speed` trong `design/collision-export.team_office.json`) và thấy 128 quá chậm. Giá trị này chưa được chép vào spec khi chốt hộp chân 28 × 14 (30/11/2026).
- **Cái giá**: nhân vật đi nhanh hơn 25%; mỗi tick 10,67 px thay vì 8,53 px. Va chạm kiểm tra theo trục nên hộp chân 28 × 14 vẫn không xuyên tường mỏng (xác nhận bằng test hiện có). Nhịp hoạt ảnh đi (10 khung/giây) không đổi.

## Cửa chạy hoạt ảnh qua các khung trung gian (chủ dự án chốt 02/12/2026)

- **Người quyết**: chủ dự án, ngày 02/12/2026: "ok, làm đi", sau câu hỏi "tại sao cửa chỉ nhảy giữa đóng và mở mà không có khung trung gian".
- **Bản gốc** (spec/12 §4.3a và §7.1): cửa chỉ có hai trạng thái `default` và `open`, vẽ bằng cách đổi khung ngay lập tức, không có hoạt ảnh.
- **Đổi thành**:
  1. Cửa chạy hoạt ảnh qua các khung trung gian của sheet nguồn. Khi cửa mở, chạy tiến từ khung 0 đến khung `open`; khi đóng, chạy lùi từ khung hiện tại về khung 0. Trạng thái đổi giữa chừng thì chạy tiếp từ khung hiện tại theo hướng mới, không nhảy về đầu hay về cuối. Tốc độ mặc định 12 khung mỗi giây, là một hằng số ở một chỗ duy nhất.
  2. Hoạt ảnh chỉ là phần vẽ. Trạng thái va chạm (`default` / `open`) và logic cửa phía server giữ nguyên: view vẫn tính trạng thái cửa từ chân nhân vật bằng `syncDoors` của `@xom/core`, và va chạm dùng trạng thái đó ngay, không đợi hoạt ảnh.
  3. Dữ liệu vẽ của mỗi loại cửa ghi số khung từ khung 0 đến khung `open`; `assets:build` nướng đủ các khung đó vào sheet của đồ vật nên lúc chạy không cần thêm file. Đồ vật không phải cửa giữ nguyên quy ước cột = trạng thái.
- **Lý do**: đổi khung tức thì trông đột ngột trong khi hình vẽ đã có sẵn các khung trung gian.
- **Cái giá**: sheet của đồ vật loại cửa lớn hơn (một cột cho mỗi khung thay vì hai cột); dữ liệu vẽ có thêm một trường số khung; chỉ là phần vẽ, không đổi va chạm hay server.

## Nhân vật gồm ba lớp vẽ sẵn màu, không đổi màu lúc chạy (chủ dự án chốt 02/12/2026)

- **Người quyết**: chủ dự án, ngày 02/12/2026, chọn phương án A (ba lớp vẽ sẵn màu) sau khi điều phối báo bộ nhân vật vẽ trong Sprite Lab không khớp spec/13.
- **Bản gốc** (spec/13 §4 đến §7): tám lớp `body`, `skin`, `eyes`, `hair`, `top`, `bottom`, `shoes`, `accessory`; màu đổi lúc chạy bằng palette swap theo dải màu khoá (da 8 tông, tóc 10 màu, mống mắt 5 màu, vải 10 màu); `Look` tám trường; catalog đề xuất 49 món giá 40 đến 200 Xu.
- **Đổi thành**:
  1. Ba lớp `body`, `outfit`, `hair`, vẽ theo thứ tự đó. Mỗi món catalog là một **kiểu** (`body_01`, `outfit_01`, `hair_01` …); `variants` là các số biến thể có thật trên đĩa (`"01"`, `"02"` …); mỗi biến thể là một sheet vẽ sẵn màu. Không palette swap. `body` là ba tông da, có mắt trong cùng ảnh và không có biến thể; `hair` được null (đầu trọc); `outfit` bắt buộc.
  2. `Look` = `{ body: { itemKey }, outfit: { itemKey, variant }, hair: { itemKey, variant } | null }`, không có `v`. Đổi `LOOK_LAYERS`, enum `look_layer`, kiểu của `users.look`; `PROTOCOL_VERSION` từ 2 lên 3.
  3. File `avatars/<layer>/<layer>-XX-YY.png` (`body/body-XX.png`); hàng `right` để trống và lật từ hàng `left`; chỉ hàng 0, 1, 3, 4, 5, 7 có hình, `sit` và `wave` chưa vẽ (TODO ở spec/13 §2).
  4. Mọi món `price: 0`; chủ dự án đặt giá sau.
  5. Migration `0014_avatar_look_layers`: mọi `users.look` không đúng dạng mới thành `{}` (chọn lại diện mạo, như tài khoản mới); mọi món `wearable` cũ đánh dấu `retired_at` và chuyển sang lớp mới gần nhất (`skin`, `eyes` sang `body`; `top`, `bottom`, `shoes`, `accessory` sang `outfit`) vì enum mới không có nhãn cũ; không xoá hàng nào của `items` và `user_items`.
- **Lý do**: các số liệu điều phối đã kiểm trên bộ nhân vật của chủ dự án (`assets-private/avatars/`): không có dải màu khoá nào (279 màu khác nhau, không có viền `#2a2433`), chỉ các hàng 0, 1, 3, 4, 5, 7 có hình, không có sheet giày, quần hay phụ kiện riêng. Tám lớp và palette swap của bản gốc không áp dụng được cho bộ này.
- **Cái giá**: phá vỡ contract (`PROTOCOL_VERSION` 3, client cũ nhận `protocol_mismatch`); mọi diện mạo đã lưu bị đặt lại; 224 file sheet thay cho khoảng 30, tải theo từng biến thể nên nhiều request hơn khi nhiều diện mạo khác nhau; người dùng chỉ chọn trong các biến thể có sẵn, không đổi màu tuỳ ý; giày, quần, phụ kiện không còn tách rời; `sit` và `wave` chưa hiện hình; món cũ không còn mặc được (vẫn giữ hàng `items` và `user_items`, đã retired).
- **Chưa kiểm**: hiển thị thật của các sheet trong cảnh và chi phí ghép với nhiều biến thể; việc nạp sheet thật vào `world-view` làm ở một PR sau.

## Tường và đồ treo tường sắp theo sortY (chủ dự án chốt 03/12/2026)

- **Người quyết**: chủ dự án, ngày 03/12/2026, chọn phương án A sau khi điều phối chỉ ra spec §5 cũ xung đột với quyết định 30/11/2026.
- **Bản gốc** (spec/12 §4.2, §5): tường ở depth cố định 3 ("nhân vật không bao giờ đứng sau tường bắc"), đồ treo tường ở depth cố định 4, không sắp theo y.
- **Đổi thành**: mỗi ô tường là một ảnh ở depth `1000 + sortY` của loại tường (cùng `y` thì cộng `x / 100000`), như đồ vật (quyết định 30/11/2026 về tường theo loại sprite và `sortY`). Đồ treo tường vẽ ở depth của ô tường nó treo vào cộng 0,5.
- **Lý do**: với tường ở depth hàng nghìn, đồ treo tường ở depth 4 nằm dưới mọi ô tường và bị che mất (22 đồ). Phương án B (giữ depth 4 và nâng ô tường) làm ô tường nằm dưới nhân vật đứng sau tường, lộ nhân vật giữa tường.
- **Cái giá**: spec §4.2 và §5 đổi; đồ treo tường phụ thuộc vào ô tường nó treo (`wallSortY` nướng trong dữ liệu vẽ).

## Cửa chỉ mở khi các cổng cho phép; client biết quyền vào zone (chủ dự án chốt 03/12/2026)

- **Người quyết**: chủ dự án, ngày 03/12/2026, sau khi điều phối báo hai lỗi đã kiểm: cửa phòng sự kiện mở khi area còn khoá, và client giật lùi ở cửa vườn và cửa phòng sự kiện.
- **Bản gốc** (spec/12 §4.3a, spec/04 §6, spec/06 hàng `zone_access`): cửa `auto` mở khi có chân nhân vật trong `interact`, không hỏi gì khác. Client không nhận danh sách `zone_access` của mình nên dự đoán mọi người đều được vào zone `private`; server dùng danh sách thật, chặn và kéo lại. Hàng `zone_access` ghi "hoãn, chưa dùng" dù world đã đọc bảng này.
- **Đổi thành**:
  1. `syncDoors` hỏi một danh sách `DoorGate` có thứ tự trước khi mở cửa; cổng đầu tiên từ chối thì cửa giữ đóng. Cổng được đánh giá cho từng người đứng trong `interact`; cửa mở khi ít nhất một người được phép. Ba cổng có sẵn: area chưa mở khoá, zone đang khoá phòng với người ngoài, người đó không được vào zone (cùng `decideZoneEntry` với bước đi của avatar). Hook `onOpen`/`onClose` chạy khi trạng thái cửa thật sự đổi và không ảnh hưởng quyết định. Cửa không đóng khi hộp chân ai đó còn đè lên hình đóng của nó. Cửa `press` vẫn chưa chạy.
  2. `space:snapshot` có thêm trường tuỳ chọn `zoneAccess` (các `zoneId` người nhận được vào) và có message mới `zone:access_changed { zoneIds, t }` gửi riêng cho người đó khi danh sách đổi. Client dùng danh sách này thay cho giả định "có quyền", và đăng ký cùng ba cổng như server. Người khác được client coi như thành viên không có quyền riêng (client không biết quyền của họ). `PROTOCOL_VERSION` giữ 3 (spec/04 §14: thêm trường tuỳ chọn và message mới không tăng).
  3. Client xử lý `area:unlocked` để mở khoá area giữa phiên (trước đó chỉ đọc `areas` của snapshot).
  4. spec/06: hàng `zone_access` đổi từ "hoãn" sang "world đọc và gửi cho client".
- **Lý do**: một luật mở cửa chỉ có một chỗ để thêm luật mới (một hàm cổng, đăng ký ở host), server và client dùng chung nên không lệch; client biết quyền thật nên không giật lùi.
- **Cái giá**: `syncDoors` thêm tham số; mỗi tick server hỏi thêm vài cổng cho mỗi cửa có người đứng gần; thêm một message và một trường tuỳ chọn; ánh xạ cửa với area và zone suy ra từ hình học bản đồ (tâm vùng `interact` nằm trong cổng của area, zone gần nhất trong tầm vùng) nên bản đồ mới phải giữ cửa sát zone của nó; hình vẽ cửa trong `world-view` (`DoorStates`) vẫn chỉ theo khoảng cách, chưa dùng các cổng.

## Ô tường thắng nhân vật khi cùng đường sắp xếp (chủ dự án chốt 03/12/2026)

- **Người quyết**: chủ dự án, ngày 03/12/2026, chọn phương án A (đổi luật hoà) thay cho phương án B (thêm hình va chạm cho các ô nắp tường).
- **Bản gốc** (spec/12 §5): depth ô tường là `1000 + sortY`, cùng `y` thì cộng `x / 100000`, nên nhân vật có chân đúng trên đường sắp xếp và `x` lớn hơn ô tường được vẽ trước tường.
- **Đổi thành**: depth ô tường cộng thêm `WALL_TIE_BUMP` = 0,05 (lớn hơn số hạng `x` tối đa khoảng 0,02, nhỏ hơn bước lớp 0,1 và đồ treo tường 0,5), nên ở cùng `y` tường luôn nằm trên nhân vật và đồ vật.
- **Lý do**: sáu ô nắp tường không có hình va chạm là chủ ý (nhân vật đi sát tường từ phía bắc, hình va chạm thật nằm ở ô bên dưới). Nhân vật đi xuống ô nắp (41,16) bị tường che khi chân ở y 513..543 rồi nhảy ra trước tường khi chân dừng ở y 544 (đúng đường 544). Các ô nắp khác: (0,2), (14,2), (25,2), (43,2), (17,21).
- **Cái giá**: spec §5 đổi một dòng; mọi ô tường thắng đồ vật cùng đường (đồ đặt đúng sát đường của tường); nhân vật đứng đúng trên đường của tường bị tường che phần thân phía trên chân.

## Cửa mang sẵn ràng buộc với area và zone trong dữ liệu bản đồ; hình vẽ cửa theo các cổng (chủ dự án chốt 03/12/2026)

- **Người quyết**: chủ dự án, ngày 03/12/2026, sau khi điều phối rà lại bản làm ngày 03/12/2026 ("Cửa chỉ mở khi các cổng cho phép").
- **Bản gốc** (mục "Cửa chỉ mở khi các cổng cho phép", phần "Cái giá"): ánh xạ cửa với area và zone được suy ra từ hình học bản đồ lúc chạy (`bindDoors`: tâm vùng `interact` nằm trong cổng của area, zone gần nhất trong tầm vùng); hình vẽ cửa trong `world-view` (`DoorStates`) vẫn chỉ mở theo khoảng cách.
- **Đổi thành**:
  1. `MapDoor` có thêm `areaKey: string | null` và `zoneKey: string | null`. Công cụ sinh dữ liệu (`scripts/gen-team-office-map.ts`, hàm `deriveDoorBindings` trong `scripts/door-binding.ts`) suy ra một lần từ file xuất bằng đúng luật cũ và ghi vào `team-office.data.ts`; nó báo lỗi nêu tên cửa khi có hai area hoặc hai zone ứng viên, hoặc khi có cổng nằm trong tầm mà không chứa tâm. Mã chạy chỉ đọc hai trường này; `bindDoors` bị xoá. Trường zone tên `zoneKey` (là `mapKey` của zone), không phải `zoneId`: lúc sinh dữ liệu chưa có id zone (client dùng id mẫu, world thay bằng id trong bảng `zones`), nên ghi id vào dữ liệu sẽ lệch giữa client và server. Cổng zone đổi `zoneKey` thành id của bản đồ đang chạy.
  2. `DoorStates` trong `world-view` không còn luật mở cửa riêng: nó đọc `WorldViewSource.doorOpen(doorKey)`, và client web trả lời bằng trạng thái cửa của chính bản đồ client (đã chạy `syncDoors` với ba cổng cho bộ dự đoán). Hook `onOpen`/`onClose` đặt ở `WorldModel.doorHooks`.
  3. World đăng ký thêm BusEvent `zone.configured` (nhóm đọc `world:<tên instance>`); khi `accessChanged` là `true` nó nạp lại `zone_access` của người đang kết nối trong space đó và gọi `SpaceSim.setZoneAccess`, nên `zone:access_changed` được gửi thật.
  4. Client đổi id phòng của avatar mình từ id trong snapshot (id database) sang id trên bản đồ (ghép theo `mapKey`) trước khi đưa cho bộ dự đoán, để người đứng trong phòng đã khoá không bị chặn khi đi trong phòng.
- **Lý do**: một nguồn sự thật cho việc "cửa này thuộc area và zone nào" nằm trong dữ liệu, kiểm tra được lúc sinh dữ liệu thay vì lỗi âm thầm lúc chạy; hình vẽ cửa và mô phỏng không thể lệch; quyền vào zone đổi giữa phiên tới được client.
- **Cái giá**: dữ liệu sinh có thêm danh sách `doors` và phải sinh lại khi đổi file thiết kế; cửa của bản đồ mới phải có ràng buộc (thiếu thì `buildTeamOfficeMap` báo lỗi); trạng thái cửa vẽ đổi theo nhịp tick 15 lần/giây của bộ dự đoán thay vì từng khung hình; `zone.configured` mới được xử lý phần quyền vào (tên, `privacy`, `mode` chưa được world áp dụng khi nhận event này). Không làm: khai báo ràng buộc cửa bằng tay trong công cụ `design/` (nếu chủ dự án muốn thì là quyết định riêng); api chưa phát `zone.configured` vì `PUT /zones/:zoneId/access` còn hoãn.

## Hộp chân nhân vật 26 × 14 (chủ dự án chốt 03/12/2026)

- **Người quyết**: chủ dự án, ngày 03/12/2026, sau khi vẽ lại va chạm trong công cụ design (bản xuất ghi `hitbox.w` = 26).
- **Bản gốc**: 28 × 14 px ở chân (quyết định 30/11/2026).
- **Đổi thành**: **26 × 14 px** ở chân; `HITBOX_W` = 26, chiều cao giữ 14.
- **Lý do**: chủ dự án đặt 26 khi chỉnh va chạm của đồ.
- **Cái giá**: mọi test và tài liệu nhắc 28 phải theo 26; vị trí đã tính theo hộp 28 có thể khác vài px.
