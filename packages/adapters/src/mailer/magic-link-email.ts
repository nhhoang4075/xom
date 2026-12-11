const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function magicLinkText(url: string, minutes: number): string {
  return `Bấm vào link để đăng nhập vào Xóm (dùng một lần, hết hạn sau khoảng ${minutes} phút):\n\n${url}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.`;
}

export function magicLinkHtml(url: string, minutes: number): string {
  const href = escapeHtml(url);
  const font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  return `<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Đăng nhập vào Xóm</title></head>
<body style="margin:0;padding:0;background:#f5f5f6;${font};color:#141417">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f6;padding:32px 16px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#ffffff;border:1px solid #e6e6e9;border-radius:16px">
<tr><td style="padding:32px 32px 8px 32px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="20" height="20" style="background:#3d53d3;border-radius:6px;font-size:0;line-height:0">&nbsp;</td>
<td style="padding-left:8px;${font};font-size:17px;font-weight:600;color:#141417">Xóm</td>
</tr></table>
</td></tr>
<tr><td style="padding:8px 32px 0 32px;${font};font-size:22px;line-height:30px;font-weight:600;color:#141417">Đăng nhập vào Xóm</td></tr>
<tr><td style="padding:8px 32px 0 32px;${font};font-size:15px;line-height:22px;color:#5a5a64">Bấm nút bên dưới để vào xóm của bạn. Link dùng một lần và hết hạn sau khoảng ${minutes} phút.</td></tr>
<tr><td style="padding:24px 32px 0 32px">
<a href="${href}" style="display:inline-block;background:#3d53d3;color:#ffffff;${font};font-size:15px;font-weight:600;line-height:20px;text-decoration:none;padding:12px 24px;border-radius:10px">Đăng nhập vào Xóm</a>
</td></tr>
<tr><td style="padding:24px 32px 0 32px;${font};font-size:13px;line-height:20px;color:#5a5a64">Nút không bấm được? Dán link này vào trình duyệt:<br><a href="${href}" style="color:#3d53d3;word-break:break-all">${href}</a></td></tr>
<tr><td style="padding:24px 32px 32px 32px;${font};font-size:13px;line-height:20px;color:#8a8a94;border-top:0">Nếu bạn không yêu cầu, hãy bỏ qua email này.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
