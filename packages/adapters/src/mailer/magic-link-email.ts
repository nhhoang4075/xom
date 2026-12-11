const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function logoUrl(url: string): string {
  try {
    return `${new URL(url).origin}/mail/logo.png`;
  } catch {
    return "";
  }
}

export function magicLinkText(url: string, minutes: number): string {
  return `Bấm vào link để đăng nhập vào Xóm (dùng một lần, hết hạn sau khoảng ${minutes} phút):\n\n${url}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.`;
}

export function magicLinkHtml(url: string, minutes: number): string {
  const href = escapeHtml(url);
  const logo = escapeHtml(logoUrl(url));
  return `<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Đăng nhập vào Xóm</title></head>
<body style="margin:0;padding:0;background:#f5f5f6;${FONT};color:#141417">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f6">
<tr><td align="center" style="padding:48px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e6e6e9;border-radius:20px">
<tr><td align="center" style="padding:48px 40px 0 40px"><img src="${logo}" width="72" height="72" alt="Xóm" style="display:block;border:0;border-radius:18px"></td></tr>
<tr><td align="center" style="padding:28px 40px 0 40px;${FONT};font-size:30px;line-height:38px;font-weight:600;color:#141417">Đăng nhập vào Xóm</td></tr>
<tr><td align="center" style="padding:12px 40px 0 40px;${FONT};font-size:16px;line-height:24px;color:#5a5a64">Bấm nút bên dưới để vào xóm của bạn.<br>Link dùng một lần và hết hạn sau khoảng ${minutes} phút.</td></tr>
<tr><td align="center" style="padding:32px 40px 0 40px">
<a href="${href}" style="display:inline-block;background:#3d53d3;color:#ffffff;${FONT};font-size:16px;font-weight:600;line-height:24px;text-decoration:none;padding:14px 40px;border-radius:12px">Đăng nhập vào Xóm</a>
</td></tr>
<tr><td align="center" style="padding:32px 40px 0 40px;${FONT};font-size:13px;line-height:20px;color:#5a5a64">Nút không bấm được? Dán link này vào trình duyệt:<br><a href="${href}" style="color:#3d53d3;word-break:break-all">${href}</a></td></tr>
<tr><td align="center" style="padding:24px 40px 48px 40px;${FONT};font-size:13px;line-height:20px;color:#8a8a94">Nếu bạn không yêu cầu, hãy bỏ qua email này.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
