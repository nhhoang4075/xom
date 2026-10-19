# AGENTS.md: hướng dẫn cho người và coding agent làm việc trên Xóm

Xóm là không gian ảo 2D trên trình duyệt để một nhóm (lớp, CLB, team, nhóm bạn) sinh hoạt cùng nhau: làm việc, họp, làm dự án, giải trí. Mỗi nhóm có một **xóm** (space) riêng: đi bằng nhân vật, lại gần là nói chuyện, cùng bảng trắng, chia sẻ tài liệu, và cùng xây xóm bằng Xu.

## Đọc trước khi làm

1. `spec/00-glossary.md`: **bắt buộc**. Dùng đúng tên ở đó cho code, bảng, message, chữ trên giao diện.
2. `spec/README.md`: bản đồ các spec. Đọc spec của phần bạn sắp làm.
3. Contract máy đọc được: `packages/protocol` (message và DTO), `packages/db` (schema), `packages/core/src/ports` (port).

## Luật không được phá

- **Không tự đặt tên mới.** Thiếu tên thì thêm vào glossary trong cùng PR.
- **Contract trước, code sau.** Message hay endpoint mới phải có schema zod trong `packages/protocol` trước khi app dùng. Bảng mới phải có trong `packages/db`.
- **Server quyết định.** Vị trí, quyền, Xu, thưởng đều do server tính. Client chỉ gửi ý định.
- **Lõi thuần.** `packages/core` không import SDK, DB, `bun`, `node:*` hay framework. SDK chỉ nằm trong `packages/adapters`. `packages/services` không import `@nestjs/*`.
- **Lưu trên web theo `spec/10-ui.md` §6.3.** Chỉ optimistic cho thao tác ít rủi ro (cài đặt, cảm xúc, theo dõi, chat) và dùng helper chung; Xu, quyền, khoá phòng, lời mời thì chờ server.
- **Mỗi bảng chỉ một service ghi** (xem `spec/03-architecture.md`).
- **Import không dùng `../`.** Trong cùng package: `#src/...` (khai báo ở `imports` của `package.json`). Sang package khác: `@xom/...`. Cùng thư mục: `./...`. Luôn ghi đuôi file (`.ts`, `.tsx`).
- **Không làm phạt người dùng.** Không đo thao tác bàn phím/chuột để chấm thưởng; chống gian bằng giới hạn và trần thưởng.

## Spec là nguồn sự thật

Code lệch spec là **lỗi của code**, kể cả khi code chạy được và test xanh. Đã có lần làm sai ở đây (ký HMAC thay EdDSA, dùng cookie làm phiên thay Bearer + refresh, backoff khác công thức) rồi sửa spec cho khớp code; đừng lặp lại.

- **Không sửa spec cho khớp code.** Spec chỉ đổi khi chủ dự án quyết định đổi thiết kế; ghi quyết định và lý do vào `spec/_decisions.md` trong cùng PR. Báo lệch thì đề xuất sửa code, không đưa "sửa spec" thành lựa chọn ngang hàng.
- **Trước khi code:** liệt kê yêu cầu cụ thể trong spec (con số, công thức, thuật toán, thư viện, giao thức, thuộc tính cookie, mã lỗi) và làm đúng như vậy. Chưa làm được thì hỏi, không tự thay bằng thứ "đơn giản hơn". Lối tắt đã được đồng ý phải có `TODO(spec/xx §y)` trong code và một issue.
- **"Tối thiểu", "lát cắt dọc"** nghĩa là ít tính năng hơn, không phải hành vi khác spec.
- **Giao việc cho agent:** trích nguyên văn yêu cầu của spec vào đề bài (không chỉ "đọc §2"); cấm tự lệch, gặp chỗ phải lệch thì báo lại.
- **Nghiệm thu:** đối chiếu từng yêu cầu của spec với code. Test do chính người viết code tạo chỉ chứng minh code khớp chính nó; giá trị trong test lấy từ spec.
- **Rà soát:** so với spec gốc cộng các thay đổi đã duyệt; xem `git log -p spec/` để tìm chỗ spec bị sửa cho khớp code.

## Công cụ

- Bun cho mọi thứ: `bun install`, `bun run`, `bun test`, `bunx`. **Không dùng npm, pnpm, yarn.**
- Node 22 chỉ để chạy Wrangler. Không cài phiên bản Node khác.
- Biome cho lint và format. TypeScript strict.
- PostgreSQL 17. Test chạm DB dùng database riêng, không dùng DB dev.

| Lệnh | Việc |
|---|---|
| `bun run check` | typecheck + lint + test |
| `bun run contracts` | sinh lại `contracts/*` từ `packages/protocol` |

## Cấu trúc repo

```
apps/web            Next.js: trang và giao diện
apps/api            NestJS trên Bun: REST
apps/world          Bun.serve WebSocket: vị trí, chat, presence
apps/collab         Hocuspocus: Yjs cho bảng trắng và ghi chú
apps/worker         Đọc EventBus: thưởng, nhắc lịch, tụ họp
packages/core       Luật thuần (không dependency)
packages/protocol   Schema zod: message realtime + DTO REST
packages/services   Use case, nhận port qua tham số
packages/db         Drizzle schema + migration
packages/adapters   Mọi SDK bên thứ ba
packages/world-view Phaser 4: chỉ vẽ trạng thái
packages/ui         Component React + design token
contracts/          Sinh tự động: openapi, asyncapi, JSON Schema
spec/               Bản thiết kế (nguồn sự thật)
docs/               Tài liệu giải thích và học stack (HTML)
```

## Ngôn ngữ

Spec, tài liệu và chữ trên giao diện viết tiếng Việt có dấu đầy đủ. Code, tên định danh, commit message bằng tiếng Anh.

## Commit

Theo [Conventional Commits](https://www.conventionalcommits.org): `<type>(<scope>): <mô tả>`, tiếng Anh, ngắn gọn, viết thường, không chấm cuối, dòng đầu ≤ 72 ký tự.

- `type`: `feat` · `fix` · `refactor` · `perf` · `test` · `docs` · `chore` · `build` · `ci` · `style`.
- `scope`: tên app hoặc package (`core`, `protocol`, `db`, `ui`, `world-view`, `api`, `world`, `worker`, `collab`, `web`) hoặc `spec`, `design`.
- Đổi phá vỡ contract: thêm `!` (`feat(protocol)!: ...`) và ghi `BREAKING CHANGE:` ở thân.
- Không thêm dòng `Co-Authored-By` của AI (Claude, Copilot…) vào commit, và không thêm dòng "Generated with…" vào PR.
- Ví dụ: `feat(db): add post audience column`, `fix(world): close stale zone visits on restart`, `docs(spec): add privacy rules for posts`.

## Nhánh và PR

- `main` luôn xanh và không ai push thẳng lên đó, kể cả agent: mọi thay đổi đi qua PR.
- Tên nhánh `<type>/<scope>-<mô-tả-ngắn>`, chữ thường, nối bằng gạch ngang, `type` và `scope` lấy như phần Commit: `feat/world-tiled-maps`, `fix/api-magic-link-redirect`, `docs/spec-branch-rules`. Nhánh của agent đặt cùng kiểu.
- Một PR làm một việc. Tiêu đề PR viết theo Conventional Commits (sẽ thành commit trên `main`). Thân PR ghi mã tính năng (`F-WLD-01`…) và cách kiểm tra.
- Gộp bằng **squash merge**. Cập nhật nhánh bằng `git rebase origin/main`, không merge `main` vào nhánh. Đã có người khác dùng nhánh thì `git push --force-with-lease`, không dùng `--force`.
- File sinh tự động (`contracts/*`, `docs/code/symbols.html`) không sửa tay, kể cả khi gỡ xung đột: rebase xong chạy lại `bun run contracts` hoặc `bun run code-map` rồi commit kết quả.
- Migration (`packages/db/drizzle`): chỉ thêm migration mới, không sửa migration đã vào `main`. Hai PR cùng thêm migration thì PR merge sau bỏ migration của mình, rebase, rồi chạy lại `bun run --filter @xom/db generate` để lấy số thứ tự kế tiếp.
- `bun.lock` xung đột: lấy bản của `main` rồi chạy `bun install`.
- PR được merge khi CI (`bun run check`) xanh và có một người duyệt (chủ dự án, hoặc điều phối với PR của agent).
- Đừng làm tiếp trên nhánh đã merge, hãy mở nhánh mới từ `main`.

## Xong nghĩa là

- `bun run check` xanh.
- Đã đối chiếu từng yêu cầu của spec liên quan với code (không chỉ nhìn test).
- Contract và spec cập nhật cùng PR nếu hành vi đổi.
- Có test cho luật nghiệp vụ mới (trong `packages/core`, không cần mạng).
- Chữ trên giao diện khớp glossary.
