/**
 * Ký tự không bao giờ có trong một đường dẫn hợp lệ của Xóm: ký tự điều khiển (`\x00`–`\x1f`, `\x7f`),
 * khoảng trắng (`\s`, gồm cả tab, xuống dòng) và dấu gạch ngược `\`.
 * Trình duyệt xử lý chúng theo kiểu khó lường: bộ đọc URL tự xoá tab và xuống dòng, và coi `\` như `/`.
 * Nhờ vậy `/\evil.com` và `/<tab>/evil.com` đều thành `//evil.com`, tức là sang trang khác.
 */
// biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
const UNSAFE_CHARS = /[\x00-\x1f\x7f\s\\]/;

/**
 * Origin giả, chỉ dùng làm gốc để `new URL` hiểu một đường dẫn tương đối.
 * Tên miền `.invalid` được dành riêng (RFC 2606), không bao giờ trỏ tới máy thật.
 */
const BASE = "http://xom.invalid";

/**
 * Làm sạch đường dẫn "đi tiếp sau khi đăng nhập" (`?next=`) để không bị chuyển hướng ra ngoài (open redirect).
 * Chỉ giữ đường dẫn cùng origin, dài tối đa 200 ký tự, không ký tự điều khiển/khoảng trắng; trả `pathname + search + hash`, hoặc `/` nếu không an toàn.
 *
 * Vì sao cần: kẻ xấu gửi link `https://xom.app/login?next=//evil.com`. Người dùng thấy tên miền Xóm nên tin,
 * đăng nhập xong lại bị đưa sang `evil.com` (thường là trang giả để lừa nhập lại mật khẩu hay mã).
 * Hàm này đi qua từng lớp chặn bên dưới; gặp lớp nào không qua thì trả `/` (trang chủ) chứ không báo lỗi.
 */
export function safeNext(raw: string | null | undefined): string {
  // Bước 1: lọc nhanh trên chuỗi gốc.
  // - Rỗng hoặc không có (`null`, `undefined`): không có chỗ để quay về.
  // - Dài quá 200 ký tự: đường dẫn thật của Xóm không dài vậy; chặn cho gọn.
  // - Không bắt đầu bằng `/`: chặn `https://evil.com`, `javascript:...`, `evil.com`.
  //   Chỉ nhận đường dẫn trong site (`/s/abc`), không nhận địa chỉ đầy đủ.
  // - Có ký tự lạ (xem UNSAFE_CHARS): chặn `/\evil.com`, `/<tab>/evil.com`.
  if (!raw || raw.length > 200 || !raw.startsWith("/") || UNSAFE_CHARS.test(raw)) return "/";

  // Bước 2: để chính trình duyệt đọc đường dẫn, theo đúng luật nó sẽ dùng khi chuyển trang.
  // Ghép với BASE vì `new URL` cần một gốc để hiểu đường dẫn tương đối.
  // Chuỗi hỏng đến mức không đọc được thì `new URL` ném lỗi; khi đó cũng trả `/`.
  let u: URL;
  try {
    u = new URL(raw, BASE);
  } catch {
    return "/";
  }

  // Bước 3: sau khi đọc, origin phải vẫn là BASE, tức là vẫn ở trong site.
  // Chặn `//evil.com`: hai dấu `/` ở đầu nghĩa là "sang host khác, giữ http/https", và trình duyệt đọc ra origin
  // `http://evil.com`. Lớp này bắt mọi kiểu viết mà bước 1 chưa nghĩ tới, vì nó hỏi thẳng trình duyệt.
  if (u.origin !== BASE) return "/";

  // Bước 4: chỉ lấy phần sau origin (`/s/abc?x=1#y`), bỏ BASE giả đi.
  // Kết quả đã được trình duyệt chuẩn hoá: `/s/../x` thành `/x`.
  const out = u.pathname + u.search + u.hash;

  // Bước 5: chính việc chuẩn hoá ở bước 4 có thể tạo ra `//` ở đầu.
  // `/.//evil.com` qua được bước 3 (origin vẫn là BASE), nhưng `/./` bị gộp nên pathname thành `//evil.com`.
  // Đưa chuỗi đó cho router thì lại sang evil.com, nên phải kiểm tra thêm một lần trên kết quả cuối.
  return out.startsWith("//") ? "/" : out;
}

/** Lấy mã lời mời từ ô nhập: nhận mã trơn hoặc link dán vào (`https://…/invite/<mã>`); trả chuỗi rỗng nếu không ra mã. */
export function inviteCodeFrom(input: string): string {
  // Bỏ khoảng trắng hai đầu (người dùng hay dán kèm dấu cách hoặc xuống dòng).
  const t = input.trim();
  if (!t) return "";
  // Có `/invite/<mã>` ở đâu đó (link đầy đủ hoặc chỉ đường dẫn): lấy phần ngay sau `/invite/`,
  // dừng ở `/`, `?`, `#` hoặc khoảng trắng. Ví dụ `https://xom.app/invite/abc123?ref=x` cho `abc123`.
  const m = /\/invite\/([^/?#\s]+)/.exec(t);
  // Tìm thấy thì trả mã. Không thấy: nếu chuỗi có `/` thì đó là một link khác, không phải lời mời, nên trả "".
  // Không có `/` thì coi cả chuỗi là mã trơn (`abc123`).
  return m?.[1] ?? (t.includes("/") ? "" : t);
}
