# me/wallet

The wallet page `/me/wallet` (F-ECO-01). Sign-in is required. It shows the person's Xu and XP, the user level and the Xu earned today, and the ledger (Xu or XP tab) with the reason and time of each entry. Data comes from `GET /me/wallets` and `GET /me/ledger`; the ledger loads more entries with the signed cursor. The page is not linked from the menus yet because the economy belongs to a later version (`spec/_decisions.md`, "Scope of the first version").

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `WalletPage`: heading, summary and ledger. |
| `layout.tsx` | Wraps the page in `OutsideFrame`. |
| `page.module.css` | Page width. |
| `_components/wallet-summary.tsx` | Xu, XP, level and today's Xu cards, with a loading and a retry state. |
| `_components/ledger-list.tsx` | Currency tabs, the entry list and "Xem thêm" paging with `useInfiniteQuery`. |
| `_components/*.module.css` | Their styles. |

The reason labels are in `lib/wallet/ledger-reason-label.ts`.

## Testing

`apps/web/test/ledger-reason-label.test.ts`.
