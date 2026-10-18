# Spec của Xóm

Bộ spec này là **bản thiết kế thống nhất** của Xóm. Thành viên hay coding agent nào tham gia cũng đọc ở đây trước khi viết code.
Tài liệu HTML trong `docs/` là tài liệu giải thích và học tập (lý do, so sánh, demo). Khi `docs/` và `spec/` mâu thuẫn, **`spec/` đúng**.

## Thứ tự đọc

| File | Nội dung | Ai cần đọc |
|---|---|---|
| [00-glossary.md](00-glossary.md) | Tên chuẩn của mọi thực thể, message, bảng; quy tắc đặt tên | Tất cả, bắt buộc |
| [01-product.md](01-product.md) | Tầm nhìn, người dùng, danh mục tính năng có mã `F-…`, ưu tiên, tiêu chí nghiệm thu | Tất cả |
| [02-domain.md](02-domain.md) | Luật nghiệp vụ: quyền, kinh tế Xu, giới hạn, vòng đời trạng thái | Backend, world-view, QA |
| [03-architecture.md](03-architecture.md) | Service, port/adapter, ai sở hữu dữ liệu nào, luồng chính | Tất cả dev |
| [04-realtime.md](04-realtime.md) | Giao thức WebSocket: message, tick, snapshot/delta, lỗi | world, web, world-view |
| [05-api.md](05-api.md) | Quy ước REST, xác thực, lỗi, phân trang, danh sách endpoint | API, web |
| [06-data.md](06-data.md) | Schema Postgres, Redis, R2; quy tắc migration | Backend |
| [10-ui.md](10-ui.md) | Design system: token, chữ, màu, component, chuyển động | Web, designer |
| [11-screens.md](11-screens.md) | Danh sách màn hình, bố cục, luồng người dùng | Web, designer, QA |
| [12-world.md](12-world.md) | Phong cách thế giới, tile, góc nhìn, quy ước Tiled, mẫu xóm | Game, người vẽ map |
| [13-avatar.md](13-avatar.md) | Nhân vật ghép lớp: spritesheet, animation, catalog diện mạo | Game, người vẽ |
| [`design/ui-preview.html`](../design/ui-preview.html), [`design/world-preview.html`](../design/world-preview.html) | Trang xem trước (mở thẳng trong trình duyệt): giao diện và thế giới, ghép từ token thật | Mọi người |

## Contract dạng máy đọc được

Contract quan trọng nhất là **code chạy được**, không phải văn bản:

| Ở đâu | Là gì | Nguồn sự thật cho |
|---|---|---|
| `packages/protocol` | Schema zod của mọi message realtime và DTO REST | Mọi app TypeScript |
| `contracts/asyncapi.yaml`, `contracts/openapi.yaml`, `contracts/schemas/*.json` | Sinh tự động từ `packages/protocol` (`bun run contracts`) | Service viết bằng ngôn ngữ khác (Go, Python…) |
| `packages/db` | Schema Drizzle + migration SQL | Postgres |
| `packages/core/src/ports` | Interface của các port | Adapter |
| `packages/ui/tokens` | Design token (CSS variables + JSON) | Web, world-view |

Không sửa file trong `contracts/` bằng tay; sửa schema zod rồi chạy lại generator.

## Đổi contract thế nào

1. Đổi tên hay thêm khái niệm: sửa `00-glossary.md` trước.
2. Sửa schema (`packages/protocol` hoặc `packages/db`) và spec tương ứng **trong cùng một PR**.
3. Chạy `bun run check` và `bun run contracts`, commit cả file sinh ra.
4. Thay đổi phá vỡ tương thích (xoá trường, đổi kiểu): tăng `PROTOCOL_VERSION` và ghi vào mục "Lịch sử thay đổi" của spec liên quan.

## Trạng thái

Spec v0.1 (17/10/2026). Chưa có code ứng dụng; repo mới có spec, contract và khung workspace.
