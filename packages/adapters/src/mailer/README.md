# Mailer adapters

Purpose: deliver the magic-link sign-in email. Production sends through the Resend HTTPS API; development logs the link to the console.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `resend.ts` | `ResendMailer` (options `ResendOptions`: `apiKey`, `from`, optional `fetch` and `baseUrl`). | `Mailer` (`@xom/core/ports/mailer`) |
| `console.ts` | `ConsoleMailer`: logs `[mail] magic link for <to>: <url>`, keeps every mail in `sent`. | `Mailer` |

## Notes

- `ResendMailer` posts JSON to `${baseUrl}/emails` (default `https://api.resend.com`) with `Authorization: Bearer <apiKey>`. It does not use SMTP.
- The validity text gives the minutes left until `expiresAt`, rounded and at least 1.
- Any non-2xx response throws `Resend responded <status>` with the response body.
- The subject and body are end-user text and stay in Vietnamese on purpose ("Đăng nhập vào Xóm"). The body tells the user the link works once and that they can ignore the mail if they did not ask for it.
- `ConsoleMailer` is refused by `createMailer` when `APP_ENV` is `production`, because it prints working login links.

## Testing

`test/mailer-contract.ts` checks that the mail contains the `/auth/verify` link and the recipient. The URL rule follows `spec/03 §4` and decision A7 in `spec/_decisions.md`. Resend request shape and error handling, plus the `createMailer` boot rules, are in `test/adapters.test.ts`.
