# economy

The "Quỹ xóm" and "Ví" side panels (F-ECO-03, F-ECO-06).

| File | Job |
|---|---|
| `fund-panel.tsx` | `FundPanel`: fund balance, xóm level with progress to the next level, "Góp vào quỹ xóm" (members only) and the paged fund ledger (members only; guests see the balance and level). |
| `wallet-panel.tsx` | `WalletPanel`: personal Xu balance, level with XP progress, the 10 latest ledger lines (no contribute button: contributing lives in the fund panel). |
| `contribute-dialog.tsx` | Asks for the amount (at least 1 Xu, not more than the wallet) and posts it with one `Idempotency-Key` per amount. Waits for the server, then refreshes the wallet, the fund and both ledgers. |
| `ledger-list.tsx` | One list for both ledgers: reason label, who (fund only), when and the signed Xu amount. |
| `level-meter.tsx` | Progress bar used for the xóm level and the user level. |
