# Premium radio discs: proposal for review

**Status:** proposed; not part of the active specification. No checkout, catalog,
audio or new permission ships with this proposal.

## Scope

The pantry radio from #365 already plays a built-in track. The ordinary playlist
work in #322, #427 and #428 stays independent: Owner/Admin can upload ordinary
tracks they have the right to use; members listen under the existing rules.
Premium discs come from a project-curated catalog, not the upload form. Uploads
cannot claim paid catalog identity, change prices or create ownership. This does
not claim to detect re-encoded copies of a recording automatically.

## Recommended first release

- Add a **Đĩa nhạc** tab to the existing Shop for the current xóm. Signed-in
  members can browse title, artist, Xu price and whether their xóm owns the disc.
  **Nghe thử** plays a separately stored clip of up to 20 seconds for the current
  listener only. Stopping, closing the tab or choosing another preview ends it.
  Preview neither retunes the shared radio nor charges Xu.
- Use the **quỹ xóm** rather than a personal wallet: the radio is shared, so the
  unlock should belong to the xóm, not to whoever presses **Mua**. For the first
  release, only Owner/Admin may buy, using the existing direct-spend ceiling of
  500 Xu; keep discs above that ceiling out of the first release rather than
  bypassing votes. No real-money checkout. Confirm the disc, the amount and
  the fund before purchase. Do not show a successful purchase before the server
  confirms it.
- The server resolves the active, approved catalog entry and price, checks
  current membership and purchasing permission, then locks the fund. Charge
  and create the xóm unlock in the same transaction using the existing Xu
  ledger and idempotency rules (05 §5, 06 §3). Enforce unique ownership by xóm
  and disc in storage: two admins buying with different keys cannot pay twice.
  Unavailable discs, changed prices or insufficient funds leave the playlist
  and balance unchanged. A stale confirmed price must be confirmed again.
- After purchase, Owner/Admin can add the owned disc to that xóm's playlist
  without buying it again. Removing the playlist entry does not revoke
  ownership. Adding it does not interrupt the current track. The Radio uses the
  approved #322 playlist semantics for shared playback.
- Store preview and full audio as separate assets. A preview response must
  never supply the full recording or a URL to it. Full playback must require
  current membership and the owning xóm's entitlement before issuing a
  short-lived playback URL. Do not expose an original-file download. A
  catalog entry can be sold only after rights for in-game playback, previews
  and the proposed unlock model are documented. Do not turn the built-in
  Pixabay track into a paid disc.

## Acceptance before activation

| Scenario | Expected result |
| --- | --- |
| Ordinary upload and default radio | Existing upload roles and flows still work; the built-in track remains free. |
| Listen before buying | Only the clipped asset plays, for the requester only; no debit or shared-state mutation. |
| Owner/Admin buys at the current price | One debit and one shared unlock; another member can listen once it is added. |
| Double click, retry, or two concurrent buyers | At most one debit and one unlock; subsequent requests reflect ownership. |
| Member buys, nonmember requests audio, or another xóm guesses a disc ID | Access denied; no debit, unlock or full-audio URL. |
| Insufficient Xu, changed price, or no longer on sale | No debit or unlock; the UI shows the reason. |
| Owner/Admin removes and re-adds a purchased disc | No additional debit; shared playback follows the existing playlist rules. |

## Decisions requested

Confirm shared ownership and fund spending vs. personal ownership and wallet
spending, the preview cap, and the first licensed catalog and its Xu prices.
After project-owner approval, record the decision in `spec/_decisions.md`,
update the affected specifications and glossary, then add protocol contracts
before wiring the API, storage and Shop. This PR does not modify #427 or #428.
