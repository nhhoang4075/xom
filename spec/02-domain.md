# 02 · Business rules

> Names follow `00-glossary.md`. Features and acceptance criteria: `01-product.md`.
> **Machine-readable contract**: `packages/core/src/rules/*` (constants + pure functions, with `bun test`) and `packages/core/src/catalog/items.ts`. The tables here and the code must match; changing one side means changing both in the same PR.

## 1. Principles

| # | Principle | Consequence |
|---|---|---|
| 1 | The server decides | Permissions, positions, Xu and rewards are computed by the server; the client sends intent. Rewards are computed by the worker from `BusEvent`, and "I got +10" is never accepted from a client |
| 2 | Do not punish users | No keyboard/mouse measuring, no requirement for the tab to be visible. Anti-cheating through caps, diminishing returns, idempotency, low caps for new accounts |
| 3 | Cooperation first, competition later | The biggest reward belongs to the xóm. No system-wide personal leaderboard |
| 4 | The core is free | Proximity, zones, whiteboard, notes, chat, Cabinet, calendar, focus sessions never need Xu |
| 5 | A day = that person's time zone | The "day" and "week" (weeks start on Monday) of personal rules are computed in the user's effective time zone (`UserSettings.timeZone`, §6.1); rules of the whole xóm use the xóm's time zone (`spaces.timezone`, §6.5). Default `Asia/Ho_Chi_Minh`. Pure functions take the time zone as a parameter (`rules/time.ts`) |

## 2. Permissions

### 2.1 Role × action matrix

Action codes match `PERMISSION_ACTIONS` in `rules/permissions.ts`; the server calls `can(role, action, ctx)`.
✅ allowed · ❌ not · ◐ allowed when the condition in the last column is met.

| Action | Code | Owner | Admin | Member | Guest | Condition ◐ |
|---|---|---|---|---|---|---|
| Edit name, description, image, visibility of the xóm | `space.update` | ✅ | ✅ | ❌ | ❌ | |
| Delete the xóm, transfer ownership, change template | `space.delete` `space.transfer` `space.change_template` | ✅ | ❌ | ❌ | ❌ | |
| View statistics | `space.view_stats` | ✅ | ✅ | ❌ | ❌ | |
| View the fund ledger | `space.view_ledger` | ✅ | ✅ | ✅ | ❌ | |
| Create invites | `member.invite` | ✅ | ✅ | ◐ | ❌ | The xóm setting "Thành viên được mời" (Members may invite) is on by default. Default: 100 uses and 7 days. The creator can choose up to 1,000 uses or no use limit, an expiry up to 30 days or no expiry, and add up to 50 email addresses |
| Change roles | `member.set_role` | ◐ | ◐ | ❌ | ❌ | Owner: any role except owner (transferring ownership uses `space.transfer`). Admin: only member ↔ guest |
| Remove, ban from the xóm | `member.kick` `member.ban` | ◐ | ◐ | ❌ | ❌ | Only against people with a lower role than your own |
| Mute other people | `member.mute` | ◐ | ◐ | ◐ | ◐ | Owner/Admin: people lower than them. Host of an ongoing meetup: member/guest in the meetup's zone |
| Report a person, post, file | `member.report` `file.report` | ✅ | ✅ | ✅ | ✅ | |
| Rename a zone | `zone.rename` | ✅ | ✅ | ❌ | ❌ | Zone kind and privacy are fixed by the template |
| Manage `zone_access`, edit the map | `zone.manage_access` `zone.edit_map` | ✅ | ✅ | ❌ | ❌ | |
| Lock a zone | `zone.lock` | ◐ | ◐ | ◐ | ❌ | Standing in the zone; zone is `open` and is not a shared zone (shared zones `pantry`, `focus` and `quiet-corner` cannot be locked) |
| Unlock | `zone.unlock` | ✅ | ✅ | ◐ | ❌ | Member: in the zone; Owner/Admin may target a locked zone from outside |
| Ask to enter | `zone.knock` | ✅ | ✅ | ✅ | ✅ | Standing outside a locked zone |
| Accept/decline a request to enter | `zone.answer_knock` | ◐ | ◐ | ◐ | ◐ | In the zone |
| Enter a locked zone with a meetup pass | `zone.bypass_lock` | ◐ | ◐ | ◐ | ◐ | Host/invitee of an ongoing meetup in the zone (`members` meetup: people who answered "Tham gia" (Attending)), regardless of role. Owner/Admin have no role-based bypass; an accepted request still grants a pass |
| Enter a private zone | (`decideZoneEntry`) | ✅ | ✅ | ◐ | ◐ | Members listed in `zone_access` may enter; Owner/Admin may always enter |
| Speak on a stage | `zone.stage_speak` | ✅ | ✅ | ◐ | ◐ | Meetup host, or invited up |
| Moderate a stage | `zone.stage_manage` | ✅ | ✅ | ◐ | ❌ | Host of the ongoing meetup |
| Start a shared rhythm | `zone.rhythm_start` | ◐ | ◐ | ◐ | ❌ | In the zone |
| Stop a shared rhythm | `zone.rhythm_stop` | ✅ | ✅ | ◐ | ◐ | The person who started it; or a person in the zone once the starter has left the zone |
| Contribute Xu to the fund | `fund.contribute` | ✅ | ✅ | ✅ | ❌ | Guests have no wallet |
| Buy directly from the fund | `fund.purchase` | ◐ | ◐ | ❌ | ❌ | Price ≤ 500 Xu |
| Propose a purchase (vote), start a construction project | `vote.create` | ◐ | ◐ | ◐ | ❌ | Account ≥ 3 days |
| Cast a vote | `vote.cast` | ◐ | ◐ | ◐ | ❌ | Account ≥ 3 days, on the list fixed when the vote opened |
| Place, move, store, upgrade items | `item.place` `item.move` `item.store` `item.upgrade` | ✅ | ✅ | ❌ | ❌ | Only bought items and the built-in recorder can be edited; the built-in recorder moves but cannot be stored; other built-in items (cabinet, calendar board, whiteboards, note board, radio) stay where they are |
| Turn on the recorder | `recorder.start` | ◐ | ◐ | ◐ | ❌ | Anyone in the zone who refuses is moved out of it; a member must host a meetup in the zone |
| View a file | `file.view` | ✅ | ✅ | ✅ | ✅ | |
| Upload a file | `file.upload` | ✅ | ✅ | ✅ | ❌ | |
| Delete a file | `file.delete` | ✅ | ✅ | ◐ | ❌ | Own files |
| Hide a reported file | `file.hide` | ✅ | ✅ | ❌ | ❌ | |
| Restore a deleted file, see the trash | `file.restore` | ✅ | ✅ | ❌ | ❌ | Within 30 days of deletion (§4.9) |
| Permanently delete a file in the trash | `file.purge` | ✅ | ✅ | ❌ | ❌ | Only a file already in the trash; frees its quota at once (§4.9) |
| View a meetup | `meetup.view` | ✅ | ✅ | ◐ | ◐ | A private meetup (`invited`) shows full details to its host, invitees and Owner/Admin. Others receive no title or host ID and see only the time and a "Sự kiện riêng" (Private event) block |
| Create a meetup | `meetup.create` | ✅ | ✅ | ✅ | ❌ | |
| Edit, cancel a meetup | `meetup.update` | ✅ | ✅ | ◐ | ❌ | Meetup host |
| Reserve a zone for a meetup | `meetup.reserve_zone` | ✅ | ✅ | ◐ | ❌ | Has permission to enter that zone |
| RSVP to a meetup | `meetup.rsvp` | ✅ | ✅ | ✅ | ✅ | Can see the meetup |
| Chat in the xóm channel | `chat.send_space` | ✅ | ✅ | ✅ | ✅ | |
| Chat in a zone channel | `chat.send_zone` | ◐ | ◐ | ◐ | ◐ | Standing in the zone |
| Delete other people's messages | `chat.delete_others` | ✅ | ✅ | ❌ | ❌ | |
| Write in the guestbook | `guestbook.write` | ❌ | ❌ | ❌ | ◐ | A visitor to a public xóm who is not a member |
| Delete a guestbook entry | `guestbook.delete` | ✅ | ✅ | ❌ | ❌ | |

### 2.2 Permission to enter a zone (`decideZoneEntry`)

> Zones in the active template are `open`. For a `private` zone, entry is checked against `zone_access` before meetup and lock rules; people without access cannot enter and do not receive an ask-to-enter action.

The world checks in order and stops at the first rule that blocks:

| Step | Condition | Result |
|---|---|---|
| 1 | `private` zone, not Owner/Admin, not in `zone_access` | Block `private`, no "Xin vào" (Ask to enter) button |
| 2 | An `invited` meetup is ongoing with the zone reserved; not Owner/Admin, not host/invitee | Block `meetup_invited_only`, no "Xin vào" (Ask to enter) button |
| 3 | Zone is locked; invitee of an ongoing meetup, or request to enter accepted (still valid) | Enter |
| 4 | Zone is locked | Block `locked`, show the **Xin vào** (Ask to enter) button |
| 5 | Otherwise | Enter |

- `zone_access` is stored per user (Owner/Admin can always enter). Nobody is moved out of a zone they are already in: when access or a role is removed, or the zone turns `private`, the person stays until they leave and cannot come back without permission.
- A space member may open a note attached to a private zone without a `zone_access` check. Reading the note does not grant entry to the zone. The minutes of an `invited` meetup also need `meetup.view` (§4.4).
- A `members` meetup with a zone reservation: only shows "Đang có lịch: …" (Booked now: …), blocks nobody.

While a zone is locked, approaching its door does not let a person inside pass through it. A person inside may move and stay in the zone, but must send `zone:unlock` before leaving. Owner/Admin may also unlock a zone from outside by sending `zone:unlock` with its `zoneId`; without `zoneId`, the message targets the zone the sender is standing in. The lock door gate preserves accepted-request and meetup-pass entry, and the shared door stays open while any avatar's foot box overlaps its closed collider, then closes after all overlapping avatars clear.

### 2.3 Joining a xóm (`visibility`, `joinPolicy`)

`visibility` decides who *sees* the xóm; `joinPolicy` decides *how* to join.

| `visibility` | Label in the UI | Where it is seen | Join by |
|---|---|---|---|
| `public` | Công khai | The "Khám phá" (Explore) page | `joinPolicy` or an invite |
| `unlisted` | Giới hạn | Not shown in "Khám phá" (Explore); only seen with the link/slug | `joinPolicy` or an invite |
| `private` | Riêng tư | Only members and invited people | **Invite only** (no `joinPolicy`, no approval) |

- `joinPolicy` (`public` and `unlisted`): `open` (join immediately by yourself, default) · `approval` (must be approved by Owner/Admin). A valid invite lets you in directly, without approval.
- Invites (link/code, expiry, number of uses, revocation) work for all three `visibility` kinds.
- With `joinPolicy: approval`, a requester submits a `JoinRequest` through `createJoinRequest` (`POST /spaces/:spaceId/join-requests`). Direct join (`POST /spaces/:spaceId/members`) returns 403. Owner/Admin approve or reject requests in the "Yêu cầu tham gia" (Join requests) tab. Requests remain pending until resolved or canceled; another request while pending returns the same request. A requester can cancel their own pending request. If the xóm is full, approval returns 409 and the request remains pending. The endpoint allows at most 5 requests per minute per user. After a rejection, the requester waits 24 hours before sending another request. A valid invite joins directly and cancels that person's pending request.
- The only built template, `team_office`, allows at most 50 members. This is the total number of members, different from the number of people on the map at the same time.

## 3. The Xu economy

### 3.1 Reward table

Constants: `REWARD_RULES` in `rules/economy.ts`.

| `RewardReason` | Xu | Count limit | Condition | Counts toward the daily cap | Idempotency key |
|---|---|---|---|---|---|
| `focus` | by minutes (§3.2) | — | The focus session has ended; counted minutes | ✅ | `focus:{focusSessionId}:{userId}` (+`:{day}` when it runs overnight) |
| `gathering` | 15 | 3/day | Present ≥ 30 minutes in the gathering (§4.5) | ✅ | `gathering:{gatheringId}:{userId}` |
| `thanks` | 3 (receiver) | Receive 10/day (new accounts 5), give 5/day, each pair A→B 2/day | In the same zone within the last 5 minutes; no thanking yourself | ✅ | `thanks:{thanksId}:{toUserId}` |
| `collab_contribution` | 5 | 1/gathering | Edit the whiteboard or note in the gathering's zone, during the gathering, with ≥ 20 Yjs updates | ✅ | `collab_contribution:{gatheringId}:{userId}` |
| `file_shared` | 5 | 3/week | ≥ 3 other people open the file within 7 days from upload | ✅ | `file_shared:{fileId}:{userId}` |
| `meetup_hosted` | 30 | 2/week | ≥ 5 people attended, not counting the host | ✅ | `meetup_hosted:{meetupId}:{occurrence}:{userId}` |
| `meetup_on_time` | 5 | 3/day | Answered "Tham gia" (Attending) and entered the zone within [−10, +5] minutes around the start time | ✅ | `meetup_on_time:{meetupId}:{occurrence}:{userId}` |
| `streak` | 5 → 20 (§4.6) | 1/day | A day that makes the streak | ❌ | `streak:{day}:{userId}` |
| `quest` | 50–300 depending on the quest | 1/quest | Quest completed | ❌ | `quest:{questId}:{userId}` |

Order in which the worker applies the rules to one reward: (1) source condition → (2) count limit (`withinCountLimit`, counted in Redis `cap:{userId}:{yyyymmdd}:{reason}`, weekly uses a week key) → (3) shared daily cap (`applyDailyCap`) → (4) fund split (`splitReward`) → (5) write the ledger in one transaction. A result of 0 Xu writes no entry but is still recorded as examined (so it is not examined again).

### 3.2 Focus sessions: diminishing formula

Focus rewards use 1 Xu per 5 minutes for the first 3 hours each day, then diminish, with a 48 Xu daily cap.

| Counted minutes in the day (user's time zone) | Rate | Maximum Xu of the tier |
|---|---|---|
| 0 – 180 | 1 Xu / 5 minutes | 36 |
| 180 – 300 | 1 Xu / 10 minutes | 12 |
| > 300 | 0 | 0 |
| **Daily cap** | | **48** |
| New account (< 3 days): 0 – 120, then 0 | 1 Xu / 5 minutes | **24** |

- `focusCoinsForDayMinutes(m) = ⌊min(m,180)/5⌋ + ⌊max(0, min(m,300) − 180)/10⌋`.
- Reward of one focus session = `f(before + session) − f(before)` (cumulative over the day, so the odd minutes of several sessions add up and are not lost to rounding).
- "Counted minutes" are minutes in the **work** phase within [start, counted end] (§4.1). Breaks in the 25/5 and 50/10 rhythms do not count. A focus session across midnight is split by the user's days (`focusMinutesByDay`), using the effective time zone for each segment.
- Camera focus measurement minutes (F-MED-08) do **not** affect Xu.

### 3.3 Shared daily cap and new accounts

| Item | Normal | New account (< 3 days since the account was created) |
|---|---|---|
| Combined Xu cap/day (the reasons that "count toward the daily cap") | 150 | 60 |
| Focus | 48 | 24 |
| Receiving thanks | 10 times/day | 5 times/day |
| Voting, proposing purchases | allowed | not allowed |

Estimate: a diligent person active ~3 hours/day gets 80–130 Xu; a group of 6 contributes ~1,000 Xu/week to the fund (enough for one small area every 1–2 weeks).

### 3.4 Fund split and XP

| Rule | Value |
|---|---|
| Share going into the xóm fund | `fundShare(x) = ⌊(20x + 50)/100⌋` (20%, rounding half up): 1→0, 2→0, 3→1, 5→1, 15→3, 30→6, 48→10 |
| Which fund | The space where the activity happened (`spaceId` of the `BusEvent`). Streak: the space of the activity that made the day count. Not tied to a space (rare) means no split |
| User wallet | `x − fundShare(x)` |
| XP | = `x` (the whole combined Xu, the fund share is not subtracted). Cannot be spent, never decreases |
| Extra contribution | A member moves personal Xu into the fund (`fund_contribution`, ≥ 1 Xu). Counts toward total contributions (xóm level) |
| Total contributions (`totalContributed`) | Σ `fund_share` + Σ `fund_contribution` of the space. Spending the fund and refunds do not reduce it |

Three ledger entries per reward: user wallet (`reason`), fund (`fund_share`, key `…:fund`), XP (`reason`, `currency: xp`, key `…:xp`).

### 3.5 User level

Cumulative XP needed for level n: **50 · n · (n − 1)**, at most level 99 (`userLevel`, `xpForLevel`).

| Level | 2 | 3 | 5 | 10 | 20 | 30 |
|---|---|---|---|---|---|---|
| XP | 100 | 300 | 1,000 | 4,500 | 19,000 | 43,500 |

The level is only for display on the profile, it unlocks no features.

The public `Profile` includes `xpInLevel = XP − xpForLevel(userLevel)` and `xpToNextLevel = xpForLevel(userLevel + 1) − xpForLevel(userLevel)`. At level 99, `xpToNextLevel` is null and the XP bar is full.

### 3.6 Xóm level

`spaceLevel(totalContributed)` in `rules/progression.ts`.

| Level | Total contributions | Item slots | Maximum whiteboards | Extra areas opened | Cabinet capacity | Stage | Perks |
|---|---|---|---|---|---|---|---|
| 1 | 0 | 12 | 1 | 1 | 1 GiB | 50 | — |
| 2 | 1,500 | 24 | 2 | 1 | 1 GiB | 50 | Change wall/floor colours, the xóm's own emotes |
| 3 | 5,000 | 40 | 4 | 2 | 3 GiB | 50 | New area number 2, nice link `xom.app/<slug>` |
| 4 | 12,000 | 60 | 6 | 99 | 3 GiB | 100 | Shown in "Xóm nổi bật" (Featured xóm) |

- "Item slots" = the number of **bought items** placed on the map at the same time. Items that come with the template and items put into storage do not count.
- The level never goes down.

### Whiteboard pages

- A xóm keeps up to **30 saved pages**. Page names contain 1–60 characters; an unnamed page uses the default `Trang n` name. A `whiteboard` item (Board) shows one page at a time; a page can be shown on any Board of the xóm, so what was drawn in one meeting zone can be opened in another.
- **A page is on at most one Board at a time.** A page that someone other than the caller has open is *in use* (the caller's own connections, in any number of tabs, do not count): it cannot be moved to another Board. A page nobody has open can be shown on this Board (the Board that held it is left with no page). "In use" is decided by the server, never by the client.
- A Board with no page creates an empty page when someone first opens it (it counts toward the 30; at the limit the Board only offers choosing or duplicating a page).
- Owner, admin and member create, rename, delete, duplicate and show pages; a guest only looks (`collabAccess`).
- Duplicating makes an independent copy, also of a page that is in use; the copy is kept in the xóm and is not shown anywhere until someone shows it.
- The number of Boards still follows the level table above.

### 3.7 Xóm stars

`spaceStars(placed)`:

| Axis | Computation |
|---|---|
| Utility | Σ by **function** (each function counted once, taking the item with the highest score) |
| Scenery | Σ `scenery` of every placed item, each `itemKey` counted at most 3 copies |

| Stars | Total ≥ | Weaker axis ≥ |
|---|---|---|
| 1 | — | — |
| 2 | 15 | 3 |
| 3 | 30 | 8 |
| 4 | 50 | 15 |
| 5 | 75 | 25 |

A new xóm (whiteboard, note board, calendar, cabinet) has utility 10 and scenery 0, so it starts at 1 star. Five stars require at least 25 utility and 25 scenery.

### 3.8 Buying items

| Rule | Value |
|---|---|
| Who buys from the fund | Owner/Admin, items ≤ 500 Xu, direct purchase |
| Items > 500 Xu | Must go through a vote (§3.9), even for the Owner |
| The fund may only be spent on | The xóm's items (`space_items`), construction projects, premium radio discs. No withdrawal to a personal wallet |
| A personal wallet may only be spent on | Wearables (`user_items`), contributing to the fund |
| Purchase and placement checks (`checkPurchase`, placement service) | The item exists and is for sale → xóm level ≥ `minSpaceLevel` → a `zoneOnly` item is placed in a zone → if placing an item with `rooms`, the zone kind is allowed (`ZoneKind`) → if placing, an item slot is free → `perSpace`/`perZone` limits → whiteboard limit for the level → enough in the fund (a balance equal to the price is enough) |
| One transaction | Lock the fund wallet `FOR UPDATE` → write the `purchase` ledger entry → subtract the balance → create `space_items` → commit → emit `item.purchased` |
| Idempotency | Header `Idempotency-Key` (a UUID the client generates for each press) → the HTTP receipt and permanent `createSpacePurchase:{userId}:{key}` ledger key (05 §5); resending the same intent returns the stored result while the receipt is retained and never charges again |
| Recorder | The built-in recorder in meeting zone B of `team_office` is free from level 1. Additional recorders cost 750 Xu, can be placed only in meeting zones, and are limited to one per zone. There is no hourly fee |

**Premium radio discs (F-ECO-10).** The built-in pantry station and ordinary uploads remain free. Only the project-curated catalog contains premium discs, and the project must confirm the music rights before sale. Current members can preview a separately clipped recording of at most 20 seconds without affecting the shared station. Only current Owner/Admin may spend the xóm fund on the disc, at an authoritative price of 1–500 Xu. Ownership belongs to the xóm, not the buyer. The same disc cannot charge the same xóm twice; membership, balance, current price and availability are server decisions. Owner/Admin may add each owned disc once to the active playlist outside the 20 private upload slots. Adding or removing an owned disc does not charge again, and adding it leaves the playing track uninterrupted.

### 3.9 Voting

| Rule | Value |
|---|---|
| Who opens | Owner/Admin/Member with an account ≥ 3 days |
| List of eligible voters | Fixed at opening: owner, admin, member with accounts ≥ 3 days |
| Proposer | The member who opens the vote counts as one yes ballot; they can change it like any ballot |
| Passing early | Yes votes ≥ `⌊eligible/2⌋ + 1` (more than half of the list) → `passed` at once |
| Passing at the deadline | Yes votes > no votes **and** yes votes ≥ `min(3, ⌊eligible/2⌋ + 1)` (3, fewer only when the list has fewer than 4 people) → `passed`. Members who did not vote are not counted |
| Deadline | 72 hours |
| Early closing as rejected | The vote can no longer pass even if every remaining member votes yes → `rejected` |
| At the deadline, not passed | No votes ≥ yes votes (with at least one no) → `rejected`; otherwise (too few yes votes) → `expired` |
| When it passes | Bought immediately in a transaction; if the fund is insufficient at that moment, the vote stays `passed`. Owner/Admin can press "Mua" (Buy) again within 7 days; after that it is cancelled |
| Concurrency | At most 3 open votes per xóm; no money is reserved in the fund |
| Casting | One vote/person, can be changed before closing |
| Cancellation | The proposer or Owner/Admin can cancel an open vote |
| Proposal reason | Required, 1–200 characters |

### 3.10 Refunds and adjustments

| Case | Handling |
|---|---|
| A user wants to return an item | No reselling or refund. The item goes into the xóm storage and can be placed again |
| A system error after money was charged (the transaction committed but a side effect failed) | A `refund` entry of the same amount, key `refund:{purchaseKey}` |
| Cheating detected | A negative `adjustment` entry (user wallet or fund), with a `note`; the balance may reach 0 but not go negative |

Never edit/delete a ledger entry; every adjustment is a new entry.

### 3.11 Anti-cheating (summary)

Daily caps; diminishing returns after 3 hours; count limits per reason; idempotency on every entry; Turnstile on sign-up; accounts < 3 days have low caps and cannot vote; personal Xu cannot be transferred to others; the fund is only spent on the xóm; items > 500 Xu need a vote; the fund ledger is public to members; thanks require the same zone within the last 5 minutes; guests (`guest`) have no wallet and do not count toward gatherings.

## 4. Lifecycles and state machines

### 4.1 Focus sessions (`rules/focus.ts`)

```
          start                         60' since the last confirmation
  ──────────────► active ─────────────────────────────► checking
                   ▲  │ ▲                                   │   │
          answer   │  │ └──────────── answer (≤ 10') ───────┘   │ 10' no answer
                   │  │ disconnect                              ▼
                   │  ▼                               ended(check_missed, endedAt = last confirmation)
           reconnect (≤ 2')  disconnected ── > 2' ──► ended(disconnected, endedAt = time of disconnection*)
  stop in any state ──► ended(stopped, endedAt = time of pressing)
  starting another focus session (other tab/xóm) ──► ended(replaced)
  over 12 hours ──► ended(stopped, endedAt = start + 12 hours)
```

| Rule | Value |
|---|---|
| Concurrent focus sessions | 1/user across the whole system. Starting again on the same connection returns `focus_active`. Starting from another connection ends the old session with `replaced`. |
| Check-in | 60 minutes after the last confirmation (starting a focus session is also a confirmation). Answered by key, button, or push notification |
| No answer | 10 minutes → ends at the **last confirmation**; the part before it is kept as is |
| Disconnection | Wait 2 minutes. Reconnected in time: continues as if never lost. Not in time: ends at the time of disconnection (or at the last confirmation if a check-in answer is pending) |
| Pressing stop | Counts as a confirmation: counted up to the stop, even while an answer is pending |
| Maximum | 12 hours/focus session |
| Presence | During a focus session: `activity: focusing` (if the user allows showing it). `away` does not affect the session |
| After ending | The world writes `focus_sessions`, emits `focus.ended`; the worker computes Xu (§3.2), tree (§4.8), streak (§4.6), draft recap if ≥ 60 minutes |

### 4.2 Shared rhythm (`ZoneRhythm`)

| Rule | Value |
|---|---|
| Who starts | A member (not a guest) who is in the zone; at most 1 rhythm per zone |
| Rhythm | `25_5` or `50_10` |
| The server keeps | `rhythm:{zoneId}` = `{ rhythm, startedAt, startedBy }`; the client computes the phase itself with `rhythmPhaseAt` |
| A person entering the zone | Sees "Nhịp 50/10" (Rhythm 50/10; "Nghỉ" during a break). `focus.autoJoinZoneRhythm` controls joining: `always` joins automatically, `ask` offers **Nhập nhịp** (Join the rhythm), and `never` shows no join action |
| Joining midway | Enters the running cycle; without a focus session yet, starts a focus session with the zone's rhythm, counting work minutes from joining |
| Leaving the zone | Leaves the rhythm; the focus session keeps running and switches to `free` |
| Who stops | The starter; Owner/Admin; anyone in the zone once the starter has left the zone |
| Automatic stop | No participant remains in the zone, or 8 hours have passed |

### 4.3 Zone lock and asking to enter (`rules/zone.ts`)

**Zone lock** (`ZoneLock`, Redis, written by the world):

| From | Event | To | Notes |
|---|---|---|---|
| unlocked | A person in an `open` zone sends `zone:lock` | locked | Emit `zone:locked` to the whole space (padlock at both camera presets) |
| locked | A person in the zone sends `zone:unlock`; Owner/Admin may send `zone:unlock {zoneId}` from outside | unlocked | All pending requests to enter → `cancelled`; a person outside without Owner/Admin role is rejected with `forbidden` |
| locked | The last person leaves the zone (including after the 30-second avatar reconnect grace period) | unlocked | Automatic ≤ 2 s; `zone:unlocked {reason: emptied, byUserId: null}`; pending requests → `cancelled` |
| locked | At least one person remains, but none may unlock the zone (every remaining occupant is a guest/visitor; Owner/Admin count as able to unlock) | unlocked | Automatic ≤ 2 s; `zone:unlocked {reason: no_unlocker, byUserId: null}`; pending requests → `cancelled` |
| locked | Owner/Admin change the zone to `private` | unlocked | `private` replaces the lock |

**Asking to enter** (`Knock`):

| From | Event | To |
|---|---|---|
| — | A person outside presses "Xin vào" (Ask to enter) (`canKnock` allows it) | `pending` (send `zone:knocked` to everyone in the zone) |
| `pending` | Someone in the zone accepts (the first person decides) | `accepted`; the requester has **60 seconds** to step in, once |
| `pending` | Someone declines | `declined` |
| `pending` | 60 seconds with no answer | `expired` (= decline) |
| `pending` | The requester cancels, walks more than 4 tiles away from the door (matches `04-realtime.md` §8), disconnects, or the zone unlocks/empties | `cancelled` |

| Limit | Value |
|---|---|
| One pending request | 1/user/zone |
| After `declined`/`expired` | Wait 30 seconds before asking again |
| Frequency | At most 3 times per zone in 5 minutes |
| Distance | Ask within 2 tiles of the zone; cancel if the requester moves more than 4 tiles away |
| Walking straight in | Host/invitee of an ongoing meetup in the zone; Owner/Admin have no role-based bypass |

### 4.4 Meetups (`rules/meetup.ts`)

The state is derived from time and is not stored separately: `upcoming` before `startsAt` → `live` from `startsAt` until `endsAt` → `ended`. The host, Owner or Admin can cancel an `upcoming` or `live` meetup. There is no draft.

| Rule | Value |
|---|---|
| Duration | 5 minutes – 12 hours |
| Kind | `meeting` · `work` · `fun` · `other` |
| Visibility | `members` (every member) · `invited` (only invitees) |
| Repetition | RRULE (daily, weekly by weekday, monthly); each repetition is an `occurrence` (start date); at most 52 occurrences; editing "only this one" creates an exception, "the whole series" edits the root and changes only the occurrences that have not started, earlier ones keep their title, time, zone and attendance |
| Zone reservation | Optional; two meetups reserving the same zone may not overlap in time; the zone shows "Đang có lịch: <tên>" (Booked now, with the name) while `live` |
| Reminder | A job at `startsAt − 10 minutes` (30-second scheduling tolerance) for people who answered "Tham gia/Có thể" (Attending/Maybe) and invitees who have not answered, with an "Đi tới" (Go to) button |
| While `live` | A sign on the map, visible at both camera presets; optionally turns on a shared rhythm by itself; optionally opens a minutes note by itself |
| Minutes (`Minutes`) | The host turns them on for the whole event (`createNotes`, off by default). Each occurrence has its own note, open from its `startsAt`, never before. Turning them on or off follows the rule for editing a series: occurrences that have started do not change. A cancelled occurrence opens no note. Minutes with content stay with the event after it ends, is cancelled, or has them turned off |
| Who opens the minutes | Whoever may see the event (`meetup.view`); a guest reads only |
| Attendance (`Attendance`) | In the hosting zone for at least min(10 minutes, 50% of the duration) during the meetup time; without a zone reservation attendance is not counted |
| On time | Answered "Tham gia" (Attending) and first entered the zone within [−10 minutes, +5 minutes] around `startsAt` → +5 Xu |
| Host reward | ≥ 5 people attended not counting the host → +30 Xu, 2 times/week |
| After `ended` | Attendance list, minutes, attached files (in the Cabinet), draft recap |
| Cancellation | Notify people who answered; past occurrences are not affected |
| Zone name | A meetup does **not** rename the zone |

### 4.5 Gatherings (`detectGatherings`)

| Step | Rule |
|---|---|
| Input | `zone_visits` of members (excluding `guest`) in the five-day examined window; an open visit counts up to `now` |
| 1 | Merge visits of the same person that are ≤ 2 minutes apart |
| 2 | Sweep each zone over time, counting the number of **different** people present |
| 3 | Take stretches with ≥ 3 people; join two stretches that are ≤ 2 minutes apart |
| 4 | A stretch ≥ 30 minutes long is a gathering |
| 5 | Counted members: present within that stretch for ≥ 30 minutes in total |
| Closing | The worker only closes (writes `gatherings`, rewards) when `ongoing = false` (ended more than 2 minutes ago). Each member's reward day = the day at the end time in that member's own effective time zone (the daily cap and "3/day" are counted by the receiver's day, not the xóm's) |
| Reward | +15 Xu per counted member, 3 times/day; `collab_contribution` is examined within the same stretch |

Rotation (A, B stay the whole time; C leaves, D enters at the same moment) is still one continuous gathering.

### 4.6 Streaks and day-off tickets (`rules/streak.ts`)

| Rule | Value |
|---|---|
| A qualifying day | ≥ 25 counted focus minutes, or presence at ≥ 1 gathering (day in the user's time zone) |
| Consecutive day | `current + 1` |
| Missed exactly 1 day, ticket left | Uses a ticket automatically, `current + 1` (the missed day adds nothing) |
| Missed ≥ 2 days, or no ticket | `current = 1`, keep `best` |
| Day-off ticket | 1/week, refilled Monday 00:00 in the user's time zone, does not accumulate |
| Display | Alive if achieved today/yesterday, or exactly 1 day missed with a ticket left |
| Solo reward/day | days 2–7: 5 · 8–14: 10 · 15–21: 15 · ≥ 22: 20 (day 1: 0) |

The public `Profile.streak` is `{ current, alive }`. `current` is the displayed streak count (0 when not alive); `alive` follows the Display rule above. Read the `streaks` row; the worker remains its only writer.

### 4.7 Quests and construction projects

| Rule | Value |
|---|---|
| Scope | `user` · `space` |
| Kind | `weekly` (each week, Monday → Sunday; in the user's time zone if `scope = user`, the xóm's if `scope = space`) · `build` (construction project) |
| Goal | `goal` jsonb: a list of `{ metric, target }`; metric: `focus_minutes`, `gatherings` (may have `minPeople`), `notes_edited`, `meetups_attended`, `thanks_given`, `coins` |
| Progress | The worker adds into `quest_progress` from `BusEvent` (the `coins` item of a construction project: from `build.contributed`); emits `quest:progressed` |
| Completion | The worker grants the reward by itself and sets `completed_at` when the goals are met; there is no manual "claim reward" step |
| Reward | 50–300 Xu for each participant, into the personal wallet; not counted toward the daily cap. `space` quests: only **participants** receive the reward, meaning people who contributed progress > 0 within the quest's period; non-participants receive nothing. The worker records participants in `quest_participants` (06-data) |
| Construction project | Tied to an `area` of the template. Starting needs a vote (the Xu goal is always > 500). The Xu part: members contribute personal Xu, Owner/Admin move money from the fund into the project (ledger `purchase` ref `build`). **All** goals met → `area:unlocked`, write `space_areas`, the world reloads collisions, fireworks |
| Example construction project | Rooftop terrace: 1,000 Xu + 20 focus hours + 5 shared notes + 3 gatherings ≥ 4 people |
| Cancelling a project | Owner/Admin cancel: contributed Xu returns to the fund (`refund`) |
| Limits | 1 open project per xóm; the number of extra areas depends on the xóm level (§3.6) |

### 4.8 Garden (`treeOutcome`)

| Focus session end | Counted minutes | Tree |
|---|---|---|
| `stopped` | ≥ 25 | `grown` |
| `stopped` | < 25 | `wilted` (stopped early yourself) |
| `check_missed` | any | `wilted` |
| `disconnected`, `replaced` | ≥ 25 | `grown` |
| `disconnected`, `replaced` | < 25 | no tree (no punishment) |

- The tree is planted in the garden of the space where the focus session started; `growing` while the focus session runs.
- The next focus session of the same user in the same garden that lasts at least 25 minutes restores one of their `wilted` trees to `grown` instead of planting a new one.
- There are no dead trees.

### 4.9 Files and the Cabinet

| Rule | Value |
|---|---|
| Types | PDF, images (png, jpg, jpeg, gif, webp), docx/pptx/xlsx, txt/md, zip; check extension and magic bytes in the first 4 KB |
| Size | 25 MiB/file; 1 GiB/xóm (level ≥ 3: 3 GiB), counting soft-deleted files not yet cleaned |
| Cabinet | Every file of the xóm; every member views and uploads; free folders + "Từ chat" (From chat) |
| Upload | Presigned PUT for 5 minutes → `complete` → the API checks the real size → write `files` → `files:changed`. Abandoned uploads are cleaned up after 24 hours |
| Download | A GET URL signed for 5 minutes after the permission check; PDF and images use inline disposition, other files use attachment disposition; domain `files.xom.app` |
| Preview and opening a file | PDF and images open inline. TXT, MD, DOCX, PPTX, XLSX and ZIP files have a text preview endpoint, limited to 30 requests per minute per user. Plain text previews read at most 400 KiB; Office and ZIP previews read the file. A preview or download writes `file_opens (file_id, user_id)` the first time; duplicate opens do not count and the uploader does not count |
| Deletion | Soft (`deleted_at`) for 30 days, Owner/Admin can restore; a job cleans R2 after 30 days. Owner/Admin can also delete a file in the trash permanently before then (object and row removed, quota freed at once). Owner/Admin see a thumbnail of a trashed chat image |
| Reports | Owner/Admin hide immediately; 3 reports from 3 different people hide a file automatically pending review |

### 4.10 Chat

| Rule | Value |
|---|---|
| Channels | `space`, `zone`, `dm` |
| Zone channel | Recipients = the people in the zone according to the server; the client does not send `zoneId` |
| Zone history | On entering a zone you receive the 50 latest messages from the last 24 hours; private zones only for people with permission |
| Space, DM history | Stored, scroll back 50 messages/page |
| Length | 1–2,000 characters after trimming; empty text is allowed when the message includes an attachment |
| Frequency | 5 messages/5 seconds and 30 messages/minute per user; exceeding → `rate_limited` |
| Bubble | 4 seconds, shown at both camera presets |
| Editing | Edit your own messages within 15 minutes; delete your own messages at any time; Owner/Admin delete other people's messages |
| DM | Follows the setting "Ai nhắn tin riêng được" (Who can send me direct messages) (§6.1); blocked people cannot send |
| Mentions | A space or zone ChatMessage carries `mentions`, up to 10 user IDs. The server removes duplicate IDs, the sender's ID and IDs outside the xóm. In a private zone it also removes members who may not enter that zone. A DM has no mentions; a nonempty DM `mentions` list is rejected. The text keeps readable `@name` forms, but the validated IDs are authoritative. More than 10 submitted IDs is a validation error. |
| @all | Optional `mentionAll` defaults to `false`. Only Owner/Admin may set it to `true` in a space or zone channel; a member or guest gets `forbidden`, and a DM with `mentionAll: true` gets `validation_failed`. The audience is everyone who can see the message: all members in the space channel, or people standing in the zone in the zone channel. The worker fans out notifications from `chat.sent` and follows existing notification settings (§6.4). |
| Attachments | Up to 5 file IDs or 5 image IDs per message, not both. Files are saved in the cabinet, folder "Từ chat" (From chat); DM images are stored privately for the two people, outside the xóm quota |

### 4.11 Presence

| State | When |
|---|---|
| `online` | Has a world connection |
| `away` | No activity (keyboard, mouse, touch) on the Xóm tab for > 10 minutes. **Display only**, does not affect focus sessions or rewards |
| `busy` | Set by yourself; turns off push notifications except meetup reminders and DMs from friends |
| `offline` | No connection left after a 30-second reconnect grace period |
| `activity` | `focusing`, `in_meetup`, `sharing_screen`; hidden if the user turns off "Hiện đang tập trung" (Show that I am focusing) |

### 4.12 Recaps (`rules/recap.ts`)

| Rule | Value |
|---|---|
| Sources (`RecapSource`) | A closed gathering (§4.5) · an ended occurrence of a meetup that reserved a zone, because attendance is not counted without one (§4.4) · a focus session that lasted at least 60 minutes from start to end |
| Who gets the draft | The people who were present: the counted members of the gathering, the attendees of the meetup, the person who focused. They must still be members (not guests) of the xóm, and allowed to see the meetup. Everyone else gets 404, or 403 for a guest |
| When | `recap_ready` goes to each of them once, when the gathering is closed, when the focus session ends, or at most 30 seconds after the `endsAt` of the meetup. Drafts wait on the feed for 7 days |
| Draft (`RecapDraft`) | Built when it is read, never stored and never posted by itself. Title, duration, people, room, the documents they uploaded to the Cabinet during the session, the minutes of the meetup or the note edited in the room during the session, and a suggested text |
| Whiteboard picture | Boards drawn on during the session and not changed since. The client draws the picture and adds it to the photos of the post; the user can remove it |
| Posting | In the xóm of the source, with the audience rules of §5.1 (default `members`). A source has at most one recap post; the next person gets that post instead. Deleting the post frees the source |
| "cùng với" | The recap names the other people who were present, and appears on their profiles to whoever may read it |
| `privacy.appearInRecaps` off | The person is not named in the drafts of others or in posts, and recaps do not appear on their profile. Turning it off also hides them from recaps posted before; turning it on does not add them to recaps posted while it was off. They still get their own drafts |

## 5. Moderation, privacy, account deletion

| Item | Rule |
|---|---|
| Remove (kick) | Leaves the xóm immediately; can come back with a still-valid invite. Wallet and wearables are kept |
| Ban from the xóm (ban) | Cannot come back until unbanned; removed from `zone_access` |
| Mute | The muted person can unmute themselves |
| Report | People, posts, comments, files, chat messages; into the queue of the xóm's Owner/Admin (content inside a xóm) or of system administration (public posts, profiles) |
| Block a user | Two-way: no DM, cannot see each other's posts, cannot follow; avatars are still visible if in the same xóm (position cannot be hidden in a shared space) |
| Visibility privacy | Who sees that I am online or which xóm I am in: everyone · friends (mutual follows) · shared_spaces (people who share a xóm with me) · nobody; default friends. Enforced on the server |
| Camera focus measurement | Opt-in, stores only a number of seconds, no images |
| Recorder | Records when someone in the zone asks: anyone who refuses is moved just outside the zone, and no answer within 60 seconds counts as consent; only real people (`Avatar.human`) are asked and counted; someone entering while consent is pending or recording must agree or cannot enter; if the requester leaves or the zone empties before recording starts, the request is cancelled; the video is a speaker view of the zone; maximum duration 2 hours; kept 30 days |
| Account deletion | Request → 14 days of waiting (signing in again cancels) → hard delete of profile, posts, comments, DMs, uploaded files, streaks and trees. Ledger entries are kept but `user_id` is anonymised (keeps the fund ledger correct). If Owner, transfer ownership first or delete the xóm when it has no other member |
| Download my data | JSON files and uploaded files, generated within ≤ 24 hours, link valid 7 days |
| Guest (`guest`) | No wallet, no rewards, not counted in gatherings; a temporary guest account expires 24 hours after creation |

### User profile

A user can change `handle` at most once per 30 days. The first handle selected at sign-up does not count. Store `handle_changed_at` as null until the first subsequent change; a refused change returns 429 `rate_limited` with `details.retryAt` set to the next eligible UTC timestamp and `retryAfterMs` set to the remaining wait. The server enforces this limit.

### 5.1 What happens in the xóm stays in the xóm

**Principle:** what happens inside a xóm (gatherings, meetups, who is in which zone, posts in the xóm) is known only to xóm members. Whatever goes outside must be taken out actively by the user. Nothing is exposed outside by itself.

| Information | Xóm member | Friend not in the same xóm | Outsider (including followers of the xóm) |
|---|---|---|---|
| Who is in which zone, gatherings, meetups | Sees (on the map and the "Đang có người" (People are here) card, F-SOC-11) | No | No |
| Which xóm I am in | Sees | "Đang ở <tên xóm>" (Now in, with the xóm name), without the zone or who you are with; follows "Riêng tư hiển thị" (Visibility privacy) | Follows "Riêng tư hiển thị" (Visibility privacy) (default: no) |
| `members` posts in the xóm (default, including recaps) | Sees | No | No |

**Audience of a post (`PostAudience`, column `posts.audience`):**

| Post | Allowed values | Default | Who can read (besides the author) |
|---|---|---|---|
| In a xóm (`space_id` present) | `members` · `public` | `members` | `members`: current members of the xóm. `public`: anyone can read if the xóm is not `private`; when the xóm becomes `private`, old `public` posts are treated as `members` |
| Personal (`space_id` null) | `followers` · `friends` · `public` | `followers` | `followers`: people following the author. `friends`: mutual follows. `public`: anyone can read |

- A `private` xóm cannot post `public` posts (api returns 422). The author can change `audience` after posting.
- Posts in a xóm use the `members` audience. The other audience values remain available for personal posts and future post flows.
- The server filters by this rule everywhere posts are read (rule `canReadPost` in `packages/core/src/rules`, applied in the queries of `packages/services/src/social`); the client does not filter by itself. Comments and reactions follow the read permission of the post.

## 6. User settings

User, xóm and device settings are separate tiers. **Rule for choosing a tier**: anything that depends on the hardware or network of the machine in use is a device setting; everything else follows the account (or the xóm if it only makes sense within one xóm). Server settings only store the part that differs from the default; the schema has a `version` so fields can be added without breaking old data; unknown fields are ignored, missing fields take the default.

### 6.1 Account settings (`UserSettings`, table `user_settings`)

Keys and values exactly follow the contract `UserSettings` in `packages/protocol/src/rest/users.ts`. When the contract changes, edit this table in the same PR.

| Group | Key | Values | Default |
|---|---|---|---|
| Appearance | `theme` | `system` · `light` · `dark` | `system` |
| | `locale` | `vi` · `en` | `vi` |
| | `timeZone` | IANA time zone name (checked by the server) | `Asia/Ho_Chi_Minh`. The "day" and "week" of personal rules are computed in this time zone (§6.5) |
| | `reducedMotion` | `system` · `on` · `off` | `system` (follows the browser's `prefers-reduced-motion`) |
| Display on the map | `display.showChatBubbles` | bool | `true` |
| Privacy | `privacy.dmFrom` | `everyone` · `shared_spaces` · `following` · `nobody` | `shared_spaces` |
| | `privacy.presenceVisibleTo` | `everyone` · `friends` · `shared_spaces` · `nobody` | `friends` |
| | `privacy.showFocusing` | bool | `true` |
| | `privacy.appearInRecaps` | bool | `true`. Recaps (§4.12) |
| Focus | `focus.defaultRhythm` | `free` · `25_5` · `50_10` | `free` |
| | `focus.checkViaPush` | bool | `true` |
| | `focus.autoJoinZoneRhythm` | `ask` · `always` · `never` | `ask`. Read only by the web, on entering a zone with a rhythm (§4.2) |
| Notifications | `notifications[kind][channel]` | bool; `kind` belongs to `NOTIFICATION_KINDS`, `channel` is `in_app` · `push` · `email` | table 6.4 |

There are also `version` (schema version, `USER_SETTINGS_VERSION`), `revision` (increments on every save, is column `user_settings.version` in the DB) and `updatedAt`.

### 6.2 Settings within a xóm (`MemberSettings`, column `space_members.settings`)

Keys follow the contract `packages/protocol/src/rest/users.ts` (matches `05-api.md` §3). When the contract changes, edit this table in the same PR.

| Key | Values | Default |
|---|---|---|
| `muteSpace` | turns off all notifications of this xóm (except requests to enter while you are in the zone, and reminders of meetups you answered "Tham gia" (Attending)) | `false` |
| `muteSpaceChat` | turns off notifications of the xóm channel | `false` |
| `pinned` | pins the xóm to the top of the list (at most 5) | `false` |

With `version`, `revision` (overwrite protection, 409), `updatedAt` as in `UserSettings`.

### 6.3 Device settings (`DeviceSettings`, localStorage, not sent to the server)

Keys follow the contract (`DeviceSettings`, `DEFAULT_DEVICE_SETTINGS`).

| Key | Values | Default |
|---|---|---|
| `cameraDeviceId`, `micDeviceId`, `speakerDeviceId` | device id or null | null (system default) |
| `mirrorSelf` | bool | `true` |
| `backgroundBlur` | `off` · `light` · `strong` | `off` |
| `backgroundImage` | `image:<key>` or null, key `bright_room` · `sunset` · `green_hills`; used instead of the blur | null |
| `videoSend` | `auto` · `saver` · `standard` · `high` | `auto` |
| `videoReceive` | `auto` · `data_saver` · `audio_only` | `auto` |
| `screenShareMode` | `text` · `video` | `text` |
| `meetingVolume` | 0–100, meeting and call volume | 80 |
| `masterVolume` | 0–100, scales calls, the radio, disc previews and effect sounds | 100 |
| `radioVolume` | 0–100 | 40 |
| `effectsVolume` | 0–100 (0 turns the effect sounds off) | 60 |
| `lastZoomLevel` | `near` · `mid` · `far` | `near` |
| `panels` | `sidebarOpen`, last `sidebarTab` | the UI default |

Additional device settings:

| Key | Values | Default | Feature |
|---|---|---|---|
| `micOnJoin`, `camOnJoin` | bool | `true`, `false` | Device check screen (S9) |
| `skipPrejoin` | bool | `false` | Device check screen (S9) |
| `noiseSuppression` | bool | `true` | Device check screen (S9) |

### 6.4 Default notification matrix (`notify[type][channel]`)

| Type | In app | Push | Email |
|---|---|---|---|
| Meetup reminder (10 minutes) | ✅ | ✅ | ❌ |
| Focus session check-in | ✅ | ✅ (per `focus.checkViaPush`) | ❌ |
| Someone asks to enter the zone you are in | ✅ | ✅ | ❌ |
| Direct message | ✅ | ✅ | ❌ |
| Mention (@) in chat | ✅ | ✅ | ❌ |
| Invite into a xóm | ✅ | ✅ | ✅ |
| New follow, comment, reaction | ✅ | ❌ | ❌ |
| New vote, vote result | ✅ | ❌ | ❌ |
| Recap draft ready | ✅ | ❌ | ❌ |
| Xóm level up, area opened | ✅ | ❌ | ❌ |
| Streak about to break (20:00 user's time if not achieved today) | ✅ | ✅ | ❌ |
| Weekly xóm summary | ❌ | ❌ | ✅ |

`busy`: only meetup reminders and friends' DMs remain on the push channel. `MemberSettings.muteSpace` wins over account settings for notifications belonging to that xóm.

The worker consumes `chat.sent` to fan out `mention` notifications for `mentions` and `mentionAll`. For `mentionAll`, the recipient set is the full audience of the message: all members of the space channel or people standing in the zone channel. Existing notification settings apply.

### 6.5 Time zone of "day" and "week"

| Item | Rule |
|---|---|
| Personal rules | Daily Xu cap, "times/day" limits, streak, day-off ticket, focus minute rate (§3.2), gathering rewards and `user` quests: by the user's own effective time zone |
| Rules of the whole xóm | `space` quests, construction projects, xóm statistics: by `spaces.timezone` |
| Changing a user's time zone | The user changes it in settings; it does not change by itself with the device. At most once per day (exceeding → 409 `quota_exceeded`). The new time zone takes effect from the next 00:00 in the currently effective time zone; the chosen and effective values are stored separately until the change takes effect |
| Banner | When the device's time zone differs from the time zone in settings, the web shows a banner suggesting a change; the user decides, and can dismiss it |
| The xóm's time zone | Column `spaces.timezone`, defaulting to the creator's effective time zone at creation. The Owner can change it; same limit of 1 time/day and effect from the next 00:00 |
| Daylight saving time | A "day" can be 23 or 25 hours long; every day computation uses a time zone library, never adds a fixed offset |

## 7. Item catalogue (`packages/core/src/catalog/items.ts`)

The DB agent seeds table `items` from this file. Wearables (`wearable`) are in `catalog/wearables.ts`.
Sizes in tiles (32 px). "Limit": `perSpace` / `perZone`. Prices, utility/scenery scores, sizes and limits follow the current item catalog.

| itemKey | Name | function | Price (Xu) | Tiles | Placement | Xóm level ≥ | Utility | Scenery | Built in | Limit | Priority |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `whiteboard` | Bảng trắng | `whiteboard` | not sold | 2×1 | wall | 1 | 3 | 0 | ✅ | by xóm level (1/2/4/6), retired (not sold) | P0 |
| `note_board` | Bảng ghi chú | `note_board` | not sold | 2×1 | wall | 1 | 2 | 0 | ✅ | 2/zone, retired (not sold) | P0 |
| `cabinet` | Tủ tài liệu | `cabinet` | not sold | 2×1 | floor | 1 | 3 | 0 | ✅ (cannot be deleted) | 1/space | P0 |
| `calendar` | Tấm lịch | `calendar` | not sold | 1×1 | wall | 1 | 2 | 0 | ✅ (cannot be deleted) | 1/space | P1 |
| `radio` | Radio | `radio` | not sold | 1×1 | floor | 1 | 4 | 1 | ✅ (`team_office` pantry) | 1/zone | P1 |
| `fame_board` | Bảng danh vọng | `fame_board` | not sold | 2×1 | wall | 1 | 3 | 2 | | 1/space, retired (not sold) | P1 |
| `projector` | Máy chiếu | `projector` | not sold | 3×1 | wall, in a zone | 1 | 6 | 0 | | 1/zone, retired (not sold) | P1 |
| `mascot_cat` | Mèo | `mascot` | 400 | 1×1 | floor (can be walked through) | 1 | 0 | 6 | | 1/space | P2 |
| `recorder` | Máy quay | `recorder` | 750 | 1×1 | floor, zones of kind `meeting` only | 1 | 6 | 0 | ✅ (one in meeting zone B of `team_office`) | 1/zone | P2 |
| `potted_plant` | Cây nhỏ | — | 30 | 1×1 | floor | 1 | 0 | 2 | | | P0 |
| `wall_clock` | Đồng hồ treo tường | — | 50 | 1×1 | wall | 1 | 0 | 2 | | | P0 |
| `rug` | Thảm | — | not sold | 2×2 | floor (can be walked through) | 1 | 0 | 2 | | retired (not sold) | P0 |
| `painting` | Tranh | — | 100 | 1×1 | wall | 1 | 0 | 3 | | | P0 |
| `bench` | Ghế dài | — | not sold | 2×1 | floor | 1 | 0 | 2 | | retired (not sold) | P0 |
| `floor_lamp` | Đèn cây | — | 60 | 1×1 | floor | 1 | 0 | 3 | | | P0 |
| `big_plant` | Cây lớn | — | 60 | 2×1 | floor | 1 | 0 | 4 | | | P0 |
| `sofa` | Sofa | — | not sold | 2×1 | floor | 1 | 0 | 4 | | retired (not sold) | P0 |
| `balloon_yellow` | Bóng bay vàng | — | 20 | 1×1 | floor (can be walked through) | 1 | 0 | 1 | | | P0 |
| `balloon_blue` | Bóng bay lam | — | 20 | 1×1 | floor (can be walked through) | 1 | 0 | 1 | | | P0 |
| `balloon_red` | Bóng bay đỏ | — | 20 | 1×1 | floor (can be walked through) | 1 | 0 | 1 | | | P0 |
| `balloon_green` | Bóng bay lục | — | 20 | 1×1 | floor (can be walked through) | 1 | 0 | 1 | | | P0 |
| `easel` | Giá tranh | — | 100 | 1×1 | floor | 1 | 0 | 3 | | | P0 |
| `christmas_tree` | Thông Giáng sinh | — | 150 | 2×1 | floor | 1 | 0 | 5 | | | P0 |
| `snack_fridge` | Đồ ăn vặt | — | 200 | 2×1 | floor | 1 | 0 | 3 | | | P0 |
| `piano` | Piano | — | 400 | 2×1 | floor | 1 | 0 | 6 | | | P0 |
| `gold_statue` | Tượng vàng | — | 500 | 1×1 | floor | 1 | 0 | 8 | | | P0 |

- A new area (1,000–2,000 Xu) is **not** an item in the catalog: its price and goals are in the xóm template (construction project, §4.7).
- Changing wall/floor colours (level 2) is a xóm level perk, not an item.
- `itemKey` is stable forever; to drop an item set `retired: true`, do not delete the row.

**Radio stations.** By default a radio plays the station in its `stationKey` as one looping playlist: the tracks play in order, then start again. Every listener seeks to (estimated server time − `startedAt`) modulo the playlist length, using the duration listed for each track. Audio files are served under hashed file names (`/audio/radio/{first 16 hex of the SHA-256}.mp3`) with no directory listing, and are only played in the app, never offered as a download. The built-in station is bundled with the web app in its static audio directory.

| stationKey | Track | Author | Length | Source | License |
|---|---|---|---|---|---|
| `coffee_lofi` | Chill Lofi | ZephiraMusic | 2:17 | https://pixabay.com/music/lofi-chill-lofi-585360/ | Pixabay Content License, https://pixabay.com/service/license-summary/ |

**Radio controls (F-GAM-10).** Nearby members can switch repeat mode or advance to the next track while playing. Nearby Owner, Admin and Member can select any playlist track to start it from the beginning, even when stopped. Selecting the playing track leaves playback unchanged. In single-track mode the current track repeats until advanced or removed. With repeat off the station stops at the end and next is disabled on the last track. Only nearby Owner/Admin can seek within the current track. A mode change preserves the playhead. Volume is personal. See 04 §11.

**Private xóm playlists (#322).** The bundled track remains first and is not removable. Validated private tracks from the same xóm follow in the Owner/Admin order, shared by every radio in that xóm. Current Owner, Admin and Member may read the playlist and listen; only Owner/Admin can add, reorder or remove private tracks. Guests and non-members cannot access uploaded tracks. The Owner/Admin who uploads confirms the right to use the track. The radio panel offers a title field when adding a track, drag-to-reorder and removal; errors use Vietnamese with diacritics. Automatic copyright takedown is deferred. These uploads do not count toward the cabinet quota (see 05 and 06).

## 8. Mapping to pure functions

| Rule | Function/constant (`packages/core/src`) |
|---|---|
| Days, weeks by time zone | `rules/time.ts`: `dayIndex(t, tz)`, `dayKey(t, tz)`, `weekIndex(t, tz)`, `splitByDay(from, to, tz)` (uses `Intl`, correct even on daylight saving transition days) |
| Reward table, caps, fund split | `rules/economy.ts`: `REWARD_RULES`, `focusReward`, `focusCoinsForDayMinutes`, `fundShare`, `splitReward`, `applyDailyCap`, `withinCountLimit`, `isNewAccount`, `rewardIdempotencyKey` |
| Levels, stars | `rules/progression.ts`: `userLevel`, `xpForLevel`, `SPACE_LEVELS`, `spaceLevel`, `contributedToNextLevel`, `spaceStars` |
| Purchase, voting | `rules/purchase.ts`: `requiresVote`, `votesNeeded`, `voteOutcome`, `checkPurchase` |
| Focus sessions, rhythm, garden | `rules/focus.ts`: `startFocus`, `focusApply`, `focusAdvance`, `focusNextDeadline`, `rhythmPhaseAt`, `workMsBetween`, `focusMinutesByDay`, `treeOutcome`, `zoneRhythmShouldStop` |
| Streak | `rules/streak.ts`: `dayQualifies`, `applyStreakDay`, `displayedStreak`, `streakReward` |
| Participants of a xóm quest | `rules/quest.ts`: `questParticipants` |
| Gatherings | `rules/gathering.ts`: `detectGatherings`, `GATHERING_DEFAULTS` |
| Zone entry, lock, asking to enter | `rules/zone.ts`: `decideZoneEntry`, `knockStatus`, `canKnock`, `KNOCK_TTL_MS`, `lockSurvives` |
| Meetups | `rules/meetup.ts`: `meetupStatus`, `reminderAt`, `validDuration`, `overlaps`, `isAttendee`, `isOnTime` |
| Recaps | `rules/recap.ts`: `RECAP`, `focusEarnsRecap`, `recapDuration`, `recapText` |
| Permissions | `rules/permissions.ts`: `can`, `PERMISSION_ACTIONS`, `outranks` |
| Backoff | `rules/backoff.ts`: `fullJitterDelay(attempt, {baseMs, capMs, random?})` (WebSocket reconnection, EventBus event redelivery) |
| Limits | `rules/limits.ts`: `CHAT`, `FILES`, `MEETUP`, `INVITE`, `PRESENCE_AWAY_AFTER_MS`, `chatAllowed` |

## NPC interactions (#459)

World controls three residents in enabled team offices. An stays behind the reception counter. Mực walks near the shelves in the quiet reading area. Mây handles games and Radio and must never route into either zone of kind `meeting`, including when renamed. Identify zones by server ID and map key. Following ends on request, departure, after five minutes, after one idle minute or after waiting 30 seconds outside a restricted zone. A requested trip ends after 30 seconds at the destination. Resume wandering when done. Each private quiz uses one generated set of five questions with four choices each. World alone scores one answer per question. A quiz expires after five idle minutes and grants no currency.

Mây retains the original table tennis behavior. The World setting `NPC_SPACE_IDS=*` enables every space. An empty value disables the feature. A comma-separated list restricts it to those space IDs. It walks through accessible areas, avoids reserved zones, stops to talk with nearby members and releases each idle conversation after 90 seconds. Several members can talk to a resident at once, each with a private thread; following, walking to a zone and changing the Radio still serve one member at a time. While Mây walks to the table, waits or plays, only that member can talk to it. Guests cannot interact. On maps with a table, members can invite the NPC without AI or quota. It walks to the north side and plays after its partner joins the south side. Movement and beginner paddle logic run independently of AI. No rewards, zone occupancy, recording consent or presence writes accrue to the NPC.
