# @xom/web

Next.js (Đợt 1): đăng nhập, tạo/vào xóm, thấy nhau di chuyển trên bản đồ canvas, chat, khoá phòng và xin vào. Chưa có sprite/Phaser.

## Chạy local

```sh
createdb xom_dev
DATABASE_URL=postgresql://localhost:5432/xom_dev bun run db:migrate
bun run dev        # api :3001 + world :3002 + web :3000
```

`bun run dev` (xem `scripts/dev.ts`) đặt sẵn `APP_ENV=dev`, `IDENTITY=fake`, `MAILER=console` và các khoá dev; biến nào đã có trong môi trường hoặc `.env` thì được ưu tiên (ví dụ `DATABASE_URL`, `API_PORT`, `WORLD_PORT`, `WEB_PORT`). Link đăng nhập qua email được in trong log của api (`[mail] magic link for …`) và hiện ở **hộp thư dev** http://localhost:3009 (đổi cổng bằng `DEV_MAILBOX_PORT`). Web đọc `NEXT_PUBLIC_API_URL` (mặc định `http://localhost:3001`).

Trang: `/login`, `/auth/verify`, `/`, `/invite/[code]`, `/s/[spaceId]`.
