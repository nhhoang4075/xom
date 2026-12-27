# 02 · Business rules

> Names follow `00-glossary.md`. Features and acceptance criteria: `01-product.md`.
> **Machine-readable contract**: `packages/core/src/rules/*` (constants + pure functions, with `bun test`) and `packages/core/src/catalog/items.ts`. The tables here and the code must match; changing one side means changing both in the same PR.
> "(proposed)" = a default set by the spec, approved by the project owner, to be rebalanced after the beta. No mark = already decided in `_decisions.md`.

## 1. Principles

| # | Principle | Consequence |
|---|---|---|
| 1 | The server decides | Permissions, positions, Xu and rewards are computed by the server; the client sends intent. Rewards are computed by the worker from `BusEvent`, and "I got +10" is never accepted from a client |
| 2 | Do not punish users | No keyboard/mouse measuring, no requirement for the tab to be visible. Anti-cheating through caps, diminishing returns, idempotency, low caps for new accounts |
| 3 | Cooperation first, competition later | The biggest reward belongs to the xóm. No system-wide personal leaderboard |
| 4 | The core is free | Proximity, zones, whiteboard, notes, chat, document cabinet, calendar, focus sessions never need Xu |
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
| Create invites | `member.invite` | ✅ | ✅ | ◐ | ❌ | The xóm setting "Thành viên được mời" (Members may invite) is on (on by default, proposed). Default maximum 100 uses (`INVITE.maxUses`) and expiry 7 days; the creator can choose another number (at most 1000) or unlimited |
| Change roles | `member.set_role` | ◐ | ◐ | ❌ | ❌ | Owner: any role except owner (transferring ownership uses `space.transfer`). Admin: only member ↔ guest |
| Remove, ban from the xóm | `member.kick` `member.ban` | ◐ | ◐ | ❌ | ❌ | Only against people with a lower role than your own |
| Mute other people | `member.mute` | ◐ | ◐ | ◐ | ◐ | Owner/Admin: people lower than them. Host of an ongoing event: member/guest in the event's zone |
| Report a person, post, file | `member.report` `file.report` | ✅ | ✅ | ✅ | ✅ | |
| Rename a room, room settings (privacy) | `zone.rename` `zone.configure` | ✅ | ✅ | ❌ | ❌ | The room name does **not** change with events |
| Manage `zone_access`, map editor | `zone.manage_access` `zone.edit_map` | ✅ | ✅ | ❌ | ❌ | `zone.manage_access`: postponed, not done in this phase (project owner decided 23/10/2026, see `_decisions.md`) |
| Lock a room | `zone.lock` | ◐ | ◐ | ◐ | ❌ | Standing in the zone; zone is `open` and is not a shared zone (coffee corner `pantry`, quiet corners `focus` and `quiet-corner` cannot be locked) |
| Unlock | `zone.unlock` | ✅ | ✅ | ◐ | ❌ | Member: in the zone; Owner/Admin may target a locked zone from outside |
| Ask to enter | `zone.knock` | ✅ | ✅ | ✅ | ✅ | Standing outside a locked zone |
| Accept/decline a request to enter | `zone.answer_knock` | ◐ | ◐ | ◐ | ◐ | In the zone |
| Enter a locked room with an event pass | `zone.bypass_lock` | ◐ | ◐ | ◐ | ◐ | Host/invitee of an ongoing event in the zone (`members` event: people who answered "Tham gia" (Attending)), regardless of role. Owner/Admin have no role-based bypass; an accepted request still grants a pass |
| Enter a private zone | (`decideZoneEntry`) | ✅ | ✅ | ◐ | ◐ | Listed in `zone_access`. `private` zone: postponed, not done in this phase (project owner decided 23/10/2026, see `_decisions.md`) |
| Speak on a stage | `zone.stage_speak` | ✅ | ✅ | ◐ | ◐ | Event host, or invited up |
| Moderate a stage | `zone.stage_manage` | ✅ | ✅ | ◐ | ❌ | Host of the ongoing event |
| Start a shared rhythm | `zone.rhythm_start` | ◐ | ◐ | ◐ | ❌ | In the zone |
| Stop a shared rhythm | `zone.rhythm_stop` | ✅ | ✅ | ◐ | ◐ | The person who started it; or a person in the zone once the starter has left the zone |
| Contribute Xu to the fund | `fund.contribute` | ✅ | ✅ | ✅ | ❌ | Guests have no wallet |
| Buy directly from the fund | `fund.purchase` | ◐ | ◐ | ❌ | ❌ | Price ≤ 500 Xu |
| Propose a purchase (vote), start a construction project | `vote.create` | ◐ | ◐ | ◐ | ❌ | Account ≥ 3 days |
| Cast a vote | `vote.cast` | ◐ | ◐ | ◐ | ❌ | Account ≥ 3 days, on the list fixed when the vote opened |
| Place, move, store, upgrade items | `item.place` `item.move` `item.store` `item.upgrade` | ✅ | ✅ | ❌ | ❌ | Only bought items and the built-in recorder can be edited; the built-in recorder moves but cannot be stored; other built-in items (cabinet, calendar board, whiteboards, radio) stay where they are |
| Turn on the recorder | `recorder.start` | ◐ | ◐ | ◐ | ❌ | Anyone in the zone who refuses is moved out of it; a member must be the event host |
| View a file | `file.view` | ✅ | ✅ | ✅ | ✅ | |
| Upload a file | `file.upload` | ✅ | ✅ | ✅ | ❌ | |
| Delete a file | `file.delete` | ✅ | ✅ | ◐ | ❌ | Own files |
| Hide a reported file | `file.hide` | ✅ | ✅ | ❌ | ❌ | |
| Restore a deleted file, see the trash | `file.restore` | ✅ | ✅ | ❌ | ❌ | Within 30 days of deletion (§4.9) |
| Permanently delete a file in the trash | `file.purge` | ✅ | ✅ | ❌ | ❌ | Only a file already in the trash; frees its quota at once (§4.9) |
| View an event | `meetup.view` | ✅ | ✅ | ◐ | ◐ | Private event (`invited`): host and invitees; others only see a "Sự kiện riêng" (Private event) block + the time (proposed) |
| Create an event | `meetup.create` | ✅ | ✅ | ✅ | ❌ | |
| Edit, cancel an event | `meetup.update` | ✅ | ✅ | ◐ | ❌ | Event host |
| Reserve a zone for an event | `meetup.reserve_zone` | ✅ | ✅ | ◐ | ❌ | Has permission to enter that zone |
| Answer an event | `meetup.rsvp` | ✅ | ✅ | ✅ | ✅ | Can see the event |
| Chat in the xóm channel | `chat.send_space` | ✅ | ✅ | ✅ | ✅ | |
| Chat in a room channel | `chat.send_zone` | ◐ | ◐ | ◐ | ◐ | Standing in the zone |
| Delete other people's messages | `chat.delete_others` | ✅ | ✅ | ❌ | ❌ | |
| Write in the guestbook | `guestbook.write` | ❌ | ❌ | ❌ | ◐ | A visitor to a public xóm who is not a member |
| Delete a guestbook entry | `guestbook.delete` | ✅ | ✅ | ❌ | ❌ | |

### 2.2 Permission to enter a zone (`decideZoneEntry`)

> Step 1 (`private` zones and `zone_access`) is postponed, not done in this phase (project owner decided 23/10/2026, see `_decisions.md`). In this phase every zone is `open`: any member can enter, unless there is a private event (step 2) or the zone is locked (steps 3-5). If redone later, the proposal discussed: people not on the list may press "Xin vào" (Ask to enter).

The world checks in order and stops at the first rule that blocks:

| Step | Condition | Result |
|---|---|---|
| 1 | `private` zone, not Owner/Admin, not in `zone_access` | Block `private`, no "Xin vào" (Ask to enter) button |
| 2 | An `invited` event is ongoing with the zone reserved; not Owner/Admin, not host/invitee | Block `meetup_invited_only`, no "Xin vào" (Ask to enter) button |
| 3 | Zone is locked; invitee of an ongoing event, or request to enter accepted (still valid) | Enter |
| 4 | Zone is locked | Block `locked`, show the **Xin vào** (Ask to enter) button |
| 5 | Otherwise | Enter |

- `zone_access` is stored per user (Owner/Admin can always enter). Nobody is moved out of a zone they are already in: when access or a role is removed, or the zone turns `private`, the person stays until they leave and cannot come back without permission.
- A `members` event with a zone reservation: only shows "Đang có lịch: …" (Booked now: …), blocks nobody.

While a zone is locked, approaching its door does not let a person inside pass through it. A person inside may move and stay in the zone, but must send `zone:unlock` before leaving. Owner/Admin may also unlock a zone from outside by sending `zone:unlock` with its `zoneId`; without `zoneId`, the message targets the zone the sender is standing in. The lock door gate preserves accepted-request and event-pass entry, and the shared door stays open while any avatar's foot box overlaps its closed collider, then closes after all overlapping avatars clear.

### 2.3 Joining a xóm (`visibility`, `joinPolicy`)

Two separate axes (project owner decided 23/10/2026): `visibility` decides who *sees* the xóm, `joinPolicy` decides *how* to join.

| `visibility` | Label in the UI | Where it is seen | Join by |
|---|---|---|---|
| `public` | Công khai | The "Khám phá" (Explore) page | `joinPolicy` or an invite |
| `unlisted` | Giới hạn | Not shown in "Khám phá" (Explore); only seen with the link/slug | `joinPolicy` or an invite |
| `private` | Riêng tư | Only members and invited people | **Invite only** (no `joinPolicy`, no approval) |

- `joinPolicy` (`public` and `unlisted`): `open` (join immediately by yourself, default) · `approval` (must be approved by Owner/Admin). A valid invite lets you in directly, without approval.
- Invites (link/code, expiry, number of uses, revocation) work for all three `visibility` kinds.
- The request/approval flow of `approval` (project owner approved the design 24/10/2026, see `_decisions.md`): the requester sends a `JoinRequest` with `createJoinRequest` (`POST /spaces/:spaceId/join-requests`); `POST /spaces/:spaceId/members` (`joinSpace`) always returns `Member`/201 and in an `approval` xóm is refused (403). Owner/Admin accept or reject in the "Yêu cầu tham gia" (Join requests) tab. A valid invite still lets you in directly and ends that person's pending request.
- Maximum number of members of a xóm: `Template.maxMembers` (default 50 for all four templates, proposed). This is the total number of members, different from the number of people on the map at the same time.

## 3. The Xu economy

### 3.1 Reward table

Constants: `REWARD_RULES` in `rules/economy.ts`.

| `RewardReason` | Xu | Count limit | Condition | Counts toward the daily cap | Idempotency key |
|---|---|---|---|---|---|
| `focus` | by minutes (§3.2) | — | The session has ended; counted minutes | ✅ | `focus:{focusSessionId}:{userId}` (+`:{day}` when it runs overnight) |
| `gathering` | 15 | 3/day | Present ≥ 30 minutes in the gathering (§4.5) | ✅ | `gathering:{gatheringId}:{userId}` |
| `thanks` | 3 (receiver) | Receive 10/day (new accounts 5), give 5/day, each pair A→B 2/day (proposed) | In the same zone within the last 5 minutes; no thanking yourself | ✅ | `thanks:{thanksId}:{toUserId}` |
| `collab_contribution` | 5 | 1/gathering | Edit the whiteboard/note in the gathering's zone, during the gathering, ≥ 20 Yjs updates (proposed) | ✅ | `collab_contribution:{gatheringId}:{userId}` |
| `file_shared` | 5 | 3/week | ≥ 3 other people open the file within 7 days from upload | ✅ | `file_shared:{fileId}:{userId}` |
| `meetup_hosted` | 30 | 2/week | ≥ 5 people attended, not counting the host | ✅ | `meetup_hosted:{meetupId}:{occurrence}:{userId}` |
| `meetup_on_time` | 5 | 3/day (proposed) | Answered "Tham gia" (Attending) and entered the zone within [−10, +5] minutes around the start time | ✅ | `meetup_on_time:{meetupId}:{occurrence}:{userId}` |
| `streak` | 5 → 20 (§4.6) | 1/day | A day that makes the streak | ❌ | `streak:{day}:{userId}` |
| `quest` | 50–300 depending on the quest | 1/quest | Quest completed | ❌ | `quest:{questId}:{userId}` |

Order in which the worker applies the rules to one reward: (1) source condition → (2) count limit (`withinCountLimit`, counted in Redis `cap:{userId}:{yyyymmdd}:{reason}`, weekly uses a week key) → (3) shared daily cap (`applyDailyCap`) → (4) fund split (`splitReward`) → (5) write the ledger in one transaction. A result of 0 Xu writes no entry but is still recorded as examined (so it is not examined again).

### 3.2 Focus sessions: diminishing formula

Decided: 1 Xu / 5 minutes, diminishing after 3 hours/day, with a daily cap. The reduction rate and the cap are proposals.

| Counted minutes in the day (user's time zone) | Rate | Maximum Xu of the tier |
|---|---|---|
| 0 – 180 | 1 Xu / 5 minutes | 36 |
| 180 – 300 | 1 Xu / 10 minutes | 12 |
| > 300 | 0 | 0 |
| **Daily cap** | | **48** |
| New account (< 3 days): 0 – 120, then 0 | 1 Xu / 5 minutes | **24** |

- `focusXuForDayMinutes(m) = ⌊min(m,180)/5⌋ + ⌊max(0, min(m,300) − 180)/10⌋`.
- Reward of one session = `f(before + session) − f(before)` (cumulative over the day, so the odd minutes of several sessions add up and are not lost to rounding).
- "Counted minutes" = minutes of the **work** phase within [start, counted end] (§4.1). Breaks of the 25/5, 50/10 rhythms are not counted (proposed). A session across midnight is split by the user's days (`focusMinutesByDay`, by the user's effective time zone at the time of each segment).
- Camera focus measurement minutes (F-MED-08) do **not** affect Xu.

### 3.3 Shared daily cap and new accounts

| Item | Normal | New account (< 3 days since the account was created) |
|---|---|---|
| Combined Xu cap/day (the reasons that "count toward the daily cap") | 150 (proposed) | 60 (proposed) |
| Focus | 48 | 24 |
| Receiving thanks | 10 times/day | 5 times/day (proposed) |
| Voting, proposing purchases | allowed | not allowed (proposed) |

Estimate: a diligent person active ~3 hours/day gets 80–130 Xu; a group of 6 contributes ~1,000 Xu/week to the fund (enough for one small area every 1–2 weeks).

### 3.4 Fund split and XP

| Rule | Value |
|---|---|
| Share going into the xóm fund | `fundShare(x) = ⌊(20x + 50)/100⌋` (20%, rounding half up): 1→0, 2→0, 3→1, 5→1, 15→3, 30→6, 48→10 (rounding method: proposed) |
| Which fund | The space where the activity happened (`spaceId` of the `BusEvent`). Streak: the space of the activity that made the day count. Not tied to a space (rare) means no split |
| User wallet | `x − fundShare(x)` |
| XP | = `x` (the whole combined Xu, the fund share is not subtracted). Cannot be spent, never decreases |
| Extra contribution | A member moves personal Xu into the fund (`fund_contribution`, ≥ 1 Xu). Counts toward total contributions (xóm level) |
| Total contributions (`totalContributed`) | Σ `fund_share` + Σ `fund_contribution` of the space. Spending the fund and refunds do not reduce it |

Three ledger entries per reward: user wallet (`reason`), fund (`fund_share`, key `…:fund`), XP (`reason`, `currency: xp`, key `…:xp`).

### 3.5 User level (proposed)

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
| 1 | 0 | 12 | 1 | 1 (proposed) | 1 GB | 50 (proposed) | — |
| 2 | 1,500 | 24 | 2 (proposed) | 1 | 1 GB | 50 | Change wall/floor colours, the xóm's own emotes |
| 3 | 5,000 | 40 | 4 (proposed) | 2 | 3 GB | 50 | New area number 2, nice link `xom.app/<slug>` |
| 4 | 12,000 | 60 (proposed) | 6 (proposed) | unlimited (proposed) | 3 GB | 100 | Shown in "Xóm nổi bật" (Featured xóm) |

- "Item slots" = the number of **bought items** placed on the map at the same time. Items that come with the template and items put into storage do not count.
- The level never goes down.

### Whiteboard pages (decided 12/12/2026)

- A xóm keeps up to **30 saved pages** (proposed number). A `whiteboard` item (Board) shows one page at a time; a page can be shown on any Board of the xóm, so what was drawn in one meeting room can be opened in another.
- **A page is on at most one Board at a time.** A page that someone other than the caller has open is *in use* (the caller's own connections, in any number of tabs, do not count): it cannot be moved to another Board. A page nobody has open can be shown on this Board (the Board that held it is left with no page). "In use" is decided by the server, never by the client.
- A Board with no page creates an empty page when someone first opens it (it counts toward the 30; at the limit the Board only offers choosing or duplicating a page).
- Owner, admin and member create, rename, delete, duplicate and show pages; a guest only looks (`collabAccess`).
- Duplicating makes an independent copy, also of a page that is in use; the copy is kept in the xóm and is not shown anywhere until someone shows it.
- The number of Boards still follows the level table above.

### 3.7 Xóm stars (proposed)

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

A new xóm (whiteboard, note board, calendar, cabinet): utility 10, scenery 0 → 1 star. 5 stars need both functional items (≥ 25 utility: add a radio, projector, hall of fame board) and varied decoration.

### 3.8 Buying items

| Rule | Value |
|---|---|
| Who buys from the fund | Owner/Admin, items ≤ 500 Xu, direct purchase |
| Items > 500 Xu | Must go through a vote (§3.9), even for the Owner |
| The fund may only be spent on | The xóm's items (`space_items`), recorder fees, construction projects, premium radio discs. No withdrawal to a personal wallet |
| A personal wallet may only be spent on | Wearables (`user_items`), contributing to the fund |
| Checks before buying (`checkPurchase`) | the item exists and is on sale → xóm level ≥ `minSpaceLevel` → a `zoneOnly` item must be placed in a zone, and an item with `rooms` only in a zone of one of those kinds (`ZoneKind`) → an item slot is free → `perSpace`/`perZone` limits → number of whiteboards for the level → enough in the fund (equal to the price can still buy) |
| One transaction | Lock the fund wallet `FOR UPDATE` → write the `purchase` ledger entry → subtract the balance → create `space_items` → commit → emit `item.purchased` |
| Idempotency | Header `Idempotency-Key` (a UUID the client generates for each press) → the HTTP receipt and permanent `createSpacePurchase:{userId}:{key}` ledger key (05 §5); resending the same intent returns the stored result while the receipt is retained and never charges again |
| Recorder | The built-in recorder in meeting room B of `team_office` is free from level 1; more can be bought for 750 Xu, meeting rooms only, one per room, with no hourly fee for now. Deferred economy proposal for purchases and use — 600 Xu + 50 Xu per hour started (`recorderCharge`, rounded up by hour, proposed). The fund must have ≥ 50 Xu to start; stops by itself when there is not enough for the next hour |

**Premium radio discs (F-ECO-10).** The built-in pantry station and ordinary uploads remain free. Only the project-curated catalog contains premium discs, and the project must confirm the music rights before sale. Current members can preview a separately clipped recording of at most 20 seconds without affecting the shared station. Only current Owner/Admin may spend the xóm fund on the disc, at an authoritative price of 1–500 Xu. Ownership belongs to the xóm, not the buyer. The same disc cannot charge the same xóm twice; membership, balance, current price and availability are server decisions. Owner/Admin may add each owned disc once to the active playlist outside the 20 private upload slots. Adding or removing an owned disc does not charge again, and adding it leaves the playing track uninterrupted.

### 3.9 Voting

| Rule | Value |
|---|---|
| Who opens | Owner/Admin/Member with an account ≥ 3 days (proposed) |
| List of eligible voters | Fixed at opening: owner, admin, member with accounts ≥ 3 days |
| Proposer | The member who opens the vote counts as one yes ballot; they can change it like any ballot |
| Passing early | Yes votes ≥ `⌊eligible/2⌋ + 1` (more than half of the list) → `passed` at once |
| Passing at the deadline | Yes votes > no votes **and** yes votes ≥ `min(3, ⌊eligible/2⌋ + 1)` (3, fewer only when the list has fewer than 4 people) → `passed`. Members who did not vote are not counted |
| Deadline | 72 hours (proposed) |
| Early closing as rejected | The vote can no longer pass even if every remaining member votes yes → `rejected` |
| At the deadline, not passed | No votes ≥ yes votes (with at least one no) → `rejected`; otherwise (too few yes votes) → `expired` |
| When it passes | Bought immediately in a transaction; if the fund is insufficient at that moment → the vote stays `passed`, Owner/Admin press "Mua" (Buy) again within 7 days (proposed), past the deadline it is cancelled |
| Concurrency | At most 3 open votes per xóm (proposed); no money is reserved in the fund |
| Casting | One vote/person, can be changed before closing |

### 3.10 Refunds and adjustments

| Case | Handling |
|---|---|
| A user wants to return an item | No reselling, no refund (proposed). The item goes into the xóm storage and can be placed again |
| A system error after money was charged (the transaction committed but a side effect failed) | A `refund` entry of the same amount, key `refund:{purchaseKey}` |
| Cheating detected | A negative `adjustment` entry (user wallet or fund), with a `note`; the balance may reach 0 but not go negative |
| Recorder stopped early | Only the hours already started are charged |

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
  starting another session (other tab/xóm) ──► ended(replaced)
  over 12 hours ──► ended(stopped, endedAt = start + 12 hours)
```

| Rule | Value |
|---|---|
| Concurrent sessions | 1/user across the whole system. Starting again on the same connection returns `focus_active`. Starting from another connection ends the old session with `replaced`. |
| Check-in | 60 minutes after the last confirmation (starting a session is also a confirmation). Answered by key, button, or push notification |
| No answer | 10 minutes → ends at the **last confirmation**; the part before it is kept as is |
| Disconnection | Wait 2 minutes (proposed). Reconnected in time: continues as if never lost. Not in time: ends at the time of disconnection (*if a check-in answer is pending, at the last confirmation) |
| Pressing stop | Counts as a confirmation: counted up to the stop, even while an answer is pending |
| Maximum | 12 hours/session (proposed) |
| Presence | During a session: `activity: focusing` (if the user allows showing it). `away` does not affect the session |
| After ending | The world writes `focus_sessions`, emits `focus.ended`; the worker computes Xu (§3.2), tree (§4.8), streak (§4.6), draft recap if ≥ 60 minutes |

### 4.2 Shared rhythm (`ZoneRhythm`)

| Rule | Value |
|---|---|
| Who starts | A member (not a guest) who is in the zone; at most 1 rhythm per zone |
| Rhythm | `25_5` or `50_10` |
| The server keeps | `rhythm:{zoneId}` = `{ rhythm, startedAt, startedBy }`; the client computes the phase itself with `rhythmPhaseAt` |
| A person entering the zone | Sees "Nhịp 50/10" (Rhythm 50/10; "Nghỉ" during a break), chooses **Nhập nhịp** (Join the rhythm) themselves |
| Joining midway | Enters the running cycle; without a focus session yet, starts a session with the zone's rhythm, counting work minutes from joining |
| Leaving the zone | Leaves the rhythm; the focus session keeps running, switching to `free` (proposed) |
| Who stops | The starter; Owner/Admin; anyone in the zone once the starter has left the zone |
| Automatic stop | Nobody in the zone is joined to the rhythm any more, or after 8 hours (proposed) |

### 4.3 Room lock and asking to enter (`rules/zone.ts`)

**Room lock** (`ZoneLock`, Redis, written by the world):

| From | Event | To | Notes |
|---|---|---|---|
| unlocked | A person in an `open` zone sends `zone:lock` | locked | Emit `zone:locked` to the whole space (padlock at every zoom level) |
| locked | A person in the zone sends `zone:unlock`; Owner/Admin may send `zone:unlock {zoneId}` from outside | unlocked | All pending requests to enter → `cancelled`; a person outside without Owner/Admin role is rejected with `forbidden` |
| locked | The last person leaves the zone (including disconnection over 2 minutes) | unlocked | Automatic ≤ 2 s; `zone:unlocked {reason: emptied, byUserId: null}`; pending requests → `cancelled` |
| locked | At least one person remains, but none may unlock the zone (every remaining occupant is a guest/visitor; Owner/Admin count as able to unlock) | unlocked | Automatic ≤ 2 s; `zone:unlocked {reason: no_unlocker, byUserId: null}`; pending requests → `cancelled` |
| locked | Owner/Admin change the zone to `private` | unlocked | `private` replaces the lock (`private` zone: postponed, not done in this phase (project owner decided 23/10/2026, see `_decisions.md`)) |

**Asking to enter** (`Knock`):

| From | Event | To |
|---|---|---|
| — | A person outside presses "Xin vào" (Ask to enter) (`canKnock` allows it) | `pending` (send `zone:knocked` to everyone in the zone) |
| `pending` | Someone in the zone accepts (the first person decides) | `accepted`; the requester has **60 seconds** to step in (proposed, matches `04-realtime.md` §8), once |
| `pending` | Someone declines | `declined` |
| `pending` | 60 seconds with no answer | `expired` (= decline) |
| `pending` | The requester cancels, walks more than 4 tiles away from the door (matches `04-realtime.md` §8), disconnects, or the room unlocks/empties | `cancelled` |

| Limit | Value |
|---|---|
| One pending request | 1/user/zone |
| After `declined`/`expired` | Wait 30 seconds before asking again (proposed) |
| Frequency | At most 3 times/zone/5 minutes (proposed) |
| Walking straight in | Owner/Admin (people in the room are told); host/invitee of an ongoing event in the zone |

### 4.4 Events (`Meetup`, `rules/meetup.ts`)

The state is derived from the time, no separate column is stored (proposed `MeetupStatus`): `upcoming` → `live` (until `startsAt`) → `ended` (until `endsAt`); `cancelled` from `upcoming` or `live` when the host/Owner/Admin cancel. There is no draft (proposed).

| Rule | Value |
|---|---|
| Duration | 5 minutes – 12 hours (proposed) |
| Kind | `meeting` · `work` · `fun` · `other` |
| Visibility | `members` (every member) · `invited` (only invitees) |
| Repetition | RRULE (daily, weekly by weekday, monthly); each repetition is an `occurrence` (start date); at most 52 occurrences; editing "only this one" creates an exception, "the whole series" edits the root and changes only the occurrences that have not started, earlier ones keep their title, time, room and attendance |
| Zone reservation | Optional; two events holding the same zone may not overlap in time; the zone shows "Đang có lịch: <tên>" (Booked now, with the name) while `live` |
| Reminder | A job at `startsAt − 10 minutes` for people who answered "Tham gia/Có thể" (Attending/Maybe) (and invitees who have not answered), with an "Đi tới" (Go to) button |
| While `live` | A sign on the map (visible in overview); optionally turns on a shared rhythm by itself; optionally opens a minutes note by itself |
| Attendance (`Attendance`) | In the hosting zone ≥ min(10 minutes, 50% of the duration) during the event time (proposed); without a zone reservation attendance is not counted |
| On time | Answered "Tham gia" (Attending) and the first entry into the zone within [−10 minutes, +5 minutes] around `startsAt` (proposed) → +5 Xu |
| Host reward | ≥ 5 people attended not counting the host → +30 Xu, 2 times/week |
| After `ended` | Attendance list, minutes, attached files (in the document cabinet), draft recap |
| Cancellation | Notify people who answered; past occurrences are not affected |
| Room name | An event does **not** rename the zone |

### 4.5 Gatherings (`detectGatherings`)

| Step | Rule |
|---|---|
| Input | `zone_visits` of members (excluding `guest`) in the examined window; an open visit counts up to `now` |
| 1 | Merge visits of the same person that are ≤ 2 minutes apart (proposed; network drop, stepping out for water) |
| 2 | Sweep each zone over time, counting the number of **different** people present |
| 3 | Take the stretches with ≥ 3 people; join two stretches that are ≤ 2 minutes apart (proposed) |
| 4 | A stretch ≥ 30 minutes long is a gathering |
| 5 | Counted members: present within that stretch for ≥ 30 minutes in total (proposed) |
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
| Day-off ticket | 1/week, refilled Monday 00:00 in the user's time zone, does not accumulate (proposed) |
| Display | Alive if achieved today/yesterday, or exactly 1 day missed with a ticket left |
| Solo reward/day | days 2–7: 5 · 8–14: 10 · 15–21: 15 · ≥ 22: 20 (day 1: 0) |

The public `Profile.streak` is `{ current, alive }`. `current` is the displayed streak count (0 when not alive); `alive` follows the Display rule above. Read the `streaks` row; the worker remains its only writer.

### 4.7 Quests and construction projects

| Rule | Value |
|---|---|
| Scope | `user` · `space` (`pair` dropped, see `_decisions.md` 23/10/2026) |
| Kind | `weekly` (each week, Monday → Sunday; in the user's time zone if `scope = user`, the xóm's if `scope = space`) · `build` (construction project) |
| Goal | `goal` jsonb: a list of `{ metric, target }`; metric: `focus_minutes`, `gatherings` (may have `minPeople`), `notes_edited`, `meetups_attended`, `thanks_given`, `coins` |
| Progress | The worker adds into `quest_progress` from `BusEvent` (the `coins` item of a construction project: from `build.contributed`); emits `quest:progressed` |
| Completion | The worker grants the reward by itself and sets `completed_at` when the goals are met; there is no manual "claim reward" step |
| Reward | 50–300 Xu for each participant, into the personal wallet; not counted toward the daily cap. `space` quests: only **participants** receive the reward, meaning people who contributed progress > 0 within the quest's period; non-participants receive nothing. The worker records participants in `quest_participants` (06-data) |
| Construction project | Tied to an `area` of the template. Starting needs a vote (the Xu goal is always > 500). The Xu part: members contribute personal Xu, Owner/Admin move money from the fund into the project (ledger `purchase` ref `build`). **All** goals met → `area:unlocked`, write `space_areas`, the world reloads collisions, fireworks |
| Example construction project (proposed) | Rooftop terrace: 1,000 Xu + 20 focus hours + 5 shared notes + 3 gatherings ≥ 4 people |
| Cancelling a project | Owner/Admin cancel: contributed Xu returns to the fund (`refund`) |
| Limits | 1 open project per xóm; the number of extra areas depends on the xóm level (§3.6) |

### 4.8 Garden (`treeOutcome`)

| Session end | Counted minutes | Tree |
|---|---|---|
| `stopped` | ≥ 25 | `grown` |
| `stopped` | < 25 | `wilted` (stopped early yourself) |
| `check_missed` | any | `wilted` |
| `disconnected`, `replaced` | ≥ 25 | `grown` |
| `disconnected`, `replaced` | < 25 | no tree (no punishment) |

- The tree is planted in the garden of the space where the session started; `growing` while the session runs.
- The next session ≥ 25 minutes of the same user in the same garden "waters back" one of their `wilted` trees into `grown` instead of planting a new one (proposed).
- There are no dead trees.

### 4.9 Documents

| Rule | Value |
|---|---|
| Types | PDF, images (png, jpg, gif, webp), docx/pptx/xlsx, txt/md, zip; check extension + magic bytes |
| Size | 25 MB/file; 1 GB/xóm (level ≥ 3: 3 GB), counting soft-deleted files not yet cleaned |
| Cabinet | Every file of the xóm; every member views, uploads; free folders + "Từ chat" (From chat) |
| Upload | Presigned PUT 5 minutes → `complete` → the API checks the real size → write `files` → `files:changed` |
| Download | A GET URL signed for 5 minutes (proposed) after the permission check; `Content-Disposition: attachment` except PDF and images; domain `files.xom.app` |
| Opening a file | Write `file_opens (file_id, user_id)` the first time, no duplicate counting; the uploader does not count |
| Deletion | Soft (`deleted_at`) for 30 days, Owner/Admin can restore; a job cleans R2 after 30 days. Owner/Admin can also delete a file in the trash permanently before then (object and row removed, quota freed at once). Owner/Admin see a thumbnail of a trashed chat image |
| Reports | Owner/Admin hide immediately; 3 reports from 3 people → hidden automatically pending review (proposed) |

### 4.10 Chat

| Rule | Value |
|---|---|
| Channels | `space`, `zone`, `dm` ("people nearby" dropped) |
| Zone channel | Recipients = the people in the zone according to the server; the client does not send `zoneId` |
| Zone history | On entering a zone you receive the 50 latest messages from the last 24 hours; private zones only for people with permission |
| Space, DM history | Stored, scroll back 50 messages/page |
| Length | 1–2,000 characters (proposed) |
| Frequency | 5 messages/5 seconds and 30 messages/minute per user (proposed); exceeding → `rate_limited` |
| Bubble | 4 seconds, hidden in overview |
| Editing | Your own messages within 15 minutes (proposed); delete your own messages at any time; Owner/Admin delete other people's messages |
| DM | Follows the setting "Ai nhắn tin riêng được" (Who can send me direct messages) (§6.1); blocked people cannot send |
| Mentions | A space or zone ChatMessage carries `mentions`, up to 10 user IDs. The server removes duplicate IDs, the sender's ID and IDs outside the xóm. In a private zone it also removes members who may not enter that zone. A DM has no mentions; a nonempty DM `mentions` list is rejected. The text keeps readable `@name` forms, but the validated IDs are authoritative. More than 10 submitted IDs is a validation error. |
| @all | Optional `mentionAll` defaults to `false`. Only Owner/Admin may set it to `true` in a space or zone channel; a member or guest gets `forbidden`, and a DM with `mentionAll: true` gets `validation_failed`. The audience is everyone who can see the message: all members in the space channel, or people standing in the zone in the zone channel. The worker fans out notifications from `chat.sent` and follows existing notification settings (§6.4). |
| Files in chat | Saved into the cabinet, folder "Từ chat" (From chat); DM: stored privately for the two people, outside the xóm quota (proposed) |

### 4.11 Presence

| State | When |
|---|---|
| `online` | Has a world connection |
| `away` | No activity (keyboard, mouse, touch) on the Xóm tab for > 10 minutes. **Display only**, does not affect focus sessions or rewards |
| `busy` | Set by yourself; turns off push notifications except event reminders and DMs from friends (proposed) |
| `offline` | No connection left (after waiting 30 seconds for a reconnect, proposed) |
| `activity` | `focusing`, `in_meetup`, `sharing_screen`; hidden if the user turns off "Hiện đang tập trung" (Show that I am focusing) |

## 5. Moderation, privacy, account deletion

| Item | Rule |
|---|---|
| Remove (kick) | Leaves the xóm immediately; can come back with a still-valid invite. Wallet and wearables are kept |
| Ban from the xóm (ban) | Cannot come back until unbanned; removed from `zone_access` |
| Mute | The muted person can unmute themselves (no hard lock, proposed) |
| Report | People, posts, comments, files, chat messages; into the queue of the xóm's Owner/Admin (content inside a xóm) or of system administration (public posts, profiles) |
| Block a user | Two-way: no DM, cannot see each other's posts, cannot follow; avatars are still visible if in the same xóm (position cannot be hidden in a shared space) |
| Visibility privacy | Who sees that I am online/which xóm I am in: everyone · friends (mutual follows) · shared_spaces (people who share a xóm with me) · nobody; default friends (decided 23/12/2026, see `_decisions.md`). Enforced on the server |
| Camera focus measurement | Opt-in, stores only a number of seconds, no images |
| Recorder | Records when someone in the zone asks: anyone who refuses is moved just outside the zone, and no answer within 60 seconds counts as consent; only real people (`Avatar.human`) are asked and counted; a newcomer during recording must agree or cannot enter; the video is a speaker view of the zone room; kept 30 days |
| Account deletion | Request → 14 days of waiting (signing in again cancels, proposed) → hard delete of profile, posts, comments, DMs, uploaded files, streaks, trees. Ledger entries are kept but `user_id` is anonymised (keeps the fund ledger correct). If Owner: must transfer ownership first, or if the xóm has no other member the xóm is deleted |
| Download my data | JSON files + uploaded files, generated within ≤ 24 hours, link valid 7 days (proposed) |
| Guest (`guest`) | No wallet, no rewards, not counted in gatherings; a temporary guest account expires 24 hours after creation, regardless of activity (project owner decided 27/12/2026, see `_decisions.md`) |

### User profile

`affiliation` is one optional public text value of 1–80 characters. `skills` is a public list of at most 8 values, each 1–24 characters, with no duplicates ignoring case. Both are editable through `PATCH /me`.

A user can change `handle` at most once per 30 days. The first handle selected at sign-up does not count. Store `handle_changed_at` as null until the first subsequent change; a refused change returns 429 `rate_limited` with `details.retryAt` set to the next eligible UTC timestamp. The server enforces this limit.

### 5.1 What happens in the xóm stays in the xóm

**Principle (decided 18/10/2026):** what happens inside a xóm (gatherings, events, who is in which room, posts in the xóm) is known only to xóm members. Whatever goes outside must be taken out actively by the user. Nothing is exposed outside by itself.

| Information | Xóm member | Friend not in the same xóm | Outsider (including followers of the xóm) |
|---|---|---|---|
| Who is in which room, gatherings, events | Sees (on the map and the "Đang có người" (People are here) card, F-SOC-11) | No | No |
| Which xóm I am in | Sees | "Đang ở <tên xóm>" (Now in, with the xóm name), without the room or who you are with; follows "Riêng tư hiển thị" (Visibility privacy) | Follows "Riêng tư hiển thị" (Visibility privacy) (default: no) |
| `members` posts in the xóm (default, including recaps) | Sees | No | No |

**Audience of a post (`PostAudience`, column `posts.audience`):**

| Post | Allowed values | Default | Who can read (besides the author) |
|---|---|---|---|
| In a xóm (`space_id` present) | `members` · `public` | `members` | `members`: current members of the xóm. `public`: anyone can read if the xóm is not `private`; when the xóm becomes `private`, old `public` posts are treated as `members` |
| Personal (`space_id` null) | `followers` · `friends` · `public` | `followers` | `followers`: people following the author. `friends`: mutual follows. `public`: anyone can read |

- A `private` xóm cannot post `public` posts (api returns 422). The author can change `audience` after posting.
- **Version v1 only builds the in-xóm experience:** the UI has no audience selector yet; posts in a xóm are always `members`. The other values exist in the schema for later extension (`01-product.md` §8).
- The server filters by this rule everywhere posts are read (rule `canReadPost` in `packages/core/src/rules`, applied in the queries of `packages/services/src/social`); the client does not filter by itself. Comments and reactions follow the read permission of the post.

## 6. User settings

Three tiers (decided). **Rule for choosing a tier**: anything that depends on the hardware or network of the machine in use is a device setting; everything else follows the account (or the xóm if it only makes sense within one xóm). Server settings only store the part that differs from the default; the schema has a `version` so fields can be added without breaking old data; unknown fields are ignored, missing fields take the default.

### 6.1 Account settings (`UserSettings`, table `user_settings`)

Keys and values exactly follow the contract `UserSettings` in `packages/protocol/src/rest/users.ts`. When the contract changes, edit this table in the same PR.

| Group | Key | Values | Default |
|---|---|---|---|
| Appearance | `theme` | `system` · `light` · `dark` | `system` |
| | `locale` | `vi` · `en` | `vi` |
| | `timeZone` | IANA time zone name (checked by the server) | `Asia/Ho_Chi_Minh`. The "day" and "week" of personal rules are computed in this time zone (§6.5) |
| | `reducedMotion` | `system` · `on` · `off` | `system` (follows the browser's `prefers-reduced-motion`) |
| Display on the map | `display.showChatBubbles` | bool | `true` |
| | `display.showNamesAtMidZoom` | bool | `true` |
| Privacy | `privacy.dmFrom` | `everyone` · `shared_spaces` · `following` · `nobody` | `shared_spaces` |
| | `privacy.presenceVisibleTo` | `everyone` · `friends` · `shared_spaces` · `nobody` | `friends` |
| | `privacy.showFocusing` | bool | `true` |
| Focus | `focus.defaultRhythm` | `free` · `25_5` · `50_10` | `free` |
| | `focus.checkViaPush` | bool | `true` |
| | `focus.autoJoinZoneRhythm` | `ask` · `always` · `never` | `ask`. Read only by the web, on entering a zone with a rhythm (§4.2) |
| Notifications | `notifications[kind][channel]` | bool; `kind` belongs to `NOTIFICATION_KINDS`, `channel` is `in_app` · `push` · `email` | table 6.4 |

There are also `version` (schema version, `USER_SETTINGS_VERSION`), `revision` (increments on every save, is column `user_settings.version` in the DB) and `updatedAt`.

**Not yet in the contract**, to be added to `UserSettings` when building the matching feature (S18 already has room for them):

| Proposed key | Values | Default | When built |
|---|---|---|---|
| `privacy.appearInRecaps` | bool | `true` | recap (F-SOC-05, F-ACC-06) |

### 6.2 Settings within a xóm (`MemberSettings`, column `space_members.settings`)

Keys follow the contract `packages/protocol/src/rest/users.ts` (matches `05-api.md` §3). When the contract changes, edit this table in the same PR.

| Key | Values | Default |
|---|---|---|
| `muteSpace` | turns off all notifications of this xóm (except requests to enter while you are in the room, and reminders of events you answered "Tham gia" (Attending)) | `false` |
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
| `meetingVolume` | 0–100, meeting and call volume (was `volume`; a saved `volume` is read as `meetingVolume`) | 80 |
| `masterVolume` | 0–100, scales calls, the radio, disc previews and effect sounds | 100 |
| `radioVolume` | 0–100 | 40 |
| `effectsVolume` | 0–100 (0 turns the effect sounds off) | 60 |
| `lastZoomLevel` | `near` · `mid` · `far` | `near` |
| `panels` | `sidebarOpen`, last `sidebarTab` | the UI default |

Not yet in the contract, to be added when building the matching feature:

| Key | Values | Default | Added when building |
|---|---|---|---|
| `micOnJoin`, `camOnJoin` | bool | `true`, `false` | device check screen (S9) |
| `skipPrejoin` | bool | `false` | device check screen (S9) |
| `noiseSuppression` | bool | `true` | device check screen (S9) |

### 6.4 Default notification matrix (`notify[type][channel]`)

| Type | In app | Push | Email |
|---|---|---|---|
| Event reminder (10 minutes) | ✅ | ✅ | ❌ |
| Focus session check-in | ✅ | ✅ (per `focus.checkViaPush`) | ❌ |
| Someone asks to enter the room you are in | ✅ | ✅ | ❌ |
| Direct message | ✅ | ✅ | ❌ |
| Mention (@) in chat | ✅ | ✅ | ❌ |
| Invite into a xóm | ✅ | ✅ | ✅ |
| New follow, comment, reaction | ✅ | ❌ | ❌ |
| New vote, vote result | ✅ | ❌ | ❌ |
| Xóm level up, area opened | ✅ | ❌ | ❌ |
| Streak about to break (20:00 user's time if not achieved today) | ✅ | ✅ | ❌ |
| Weekly xóm summary | ❌ | ❌ | ✅ |

`busy`: only event reminders and friends' DMs remain on the push channel. `MemberSettings.muteSpace` wins over account settings for notifications belonging to that xóm.

The worker consumes `chat.sent` to fan out `mention` notifications for `mentions` and `mentionAll`. For `mentionAll`, the recipient set is the full audience of the message: all members of the space channel or people standing in the zone channel. Existing notification settings apply.

### 6.5 Time zone of "day" and "week" (project owner decided 23/10/2026)

| Item | Rule |
|---|---|
| Personal rules | Daily Xu cap, "times/day" limits, streak, day-off ticket, focus minute rate (§3.2), gathering rewards and `user` quests: by the user's own effective time zone |
| Rules of the whole xóm | `space` quests, construction projects, xóm statistics: by `spaces.timezone` |
| Changing a user's time zone | The user changes it in settings; it does not change by itself with the device. At most 1 time per day (exceeding → 409 `quota_exceeded`). The new time zone takes effect from the next 00:00 in the currently effective time zone (proposed storage: the chosen value and the effective value, the worker/server switches when due) |
| Banner | When the device's time zone differs from the time zone in settings, the web shows a banner suggesting a change; the user decides, and can dismiss it |
| The xóm's time zone | Column `spaces.timezone`, defaulting to the creator's effective time zone at creation. The Owner can change it; same limit of 1 time/day and effect from the next 00:00 |
| Daylight saving time | A "day" can be 23 or 25 hours long; every day computation uses a time zone library, never adds a fixed offset |

## 7. Item catalogue (`packages/core/src/catalog/items.ts`)

The DB agent seeds table `items` from this file. Wearables (`wearable`) are in `catalog/wearables.ts`.
Sizes in tiles (32 px). "Limit": `perSpace` / `perZone`. Prices of decoration and functional items per `_decisions.md`; prices of the whiteboard and note board, utility/scenery scores, sizes, limits: proposed.

| itemKey | Name | function | Price (Xu) | Tiles | Placement | Xóm level ≥ | Utility | Scenery | Built in | Limit | Priority |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `whiteboard` | Bảng trắng | `whiteboard` | 100 | 2×1 | wall | 1 | 3 | 0 | ✅ | by xóm level (1/2/4/6), retired (not sold) | P0 |
| `note_board` | Bảng ghi chú | `note_board` | 60 | 2×1 | wall | 1 | 2 | 0 | ✅ | 2/zone, retired (not sold) | P0 |
| `cabinet` | Tủ tài liệu | `cabinet` | not sold | 2×1 | floor | 1 | 3 | 0 | ✅ (cannot be deleted) | 1/space | P0 |
| `calendar` | Tấm lịch | `calendar` | not sold | 1×1 | wall | 1 | 2 | 0 | ✅ (cannot be deleted) | 1/space | P1 |
| `radio` | Radio | `radio` | not sold | 1×1 | floor | 1 | 4 | 1 | ✅ (`team_office` coffee corner) | 1/zone | P1 |
| `fame_board` | Bảng danh vọng | `fame_board` | 250 | 2×1 | wall | 1 | 3 | 2 | | 1/space, retired (not sold) | P1 |
| `projector` | Máy chiếu | `projector` | 300 | 3×1 | wall, in a zone | 1 | 6 | 0 | | 1/zone, retired (not sold) | P1 |
| `mascot_cat` | Mèo | `mascot` | 400 | 1×1 | floor (can be walked through) | 1 | 0 | 6 | | 1/space | P2 |
| `recorder` | Máy quay | `recorder` | 750 | 1×1 | floor, meeting rooms only | 1 | 6 | 0 | ✅ (one in meeting room B of `team_office`) | 1/zone | P2 |
| `potted_plant` | Cây nhỏ | — | 30 | 1×1 | floor | 1 | 0 | 2 | | | P0 |
| `wall_clock` | Đồng hồ treo tường | — | 50 | 1×1 | wall | 1 | 0 | 2 | | | P0 |
| `rug` | Thảm | — | 40 | 2×2 | floor (can be walked through) | 1 | 0 | 2 | | retired (not sold) | P0 |
| `painting` | Tranh | — | 50 | 1×1 | wall | 1 | 0 | 3 | | | P0 |
| `bench` | Ghế dài | — | 50 | 2×1 | floor | 1 | 0 | 2 | | retired (not sold) | P0 |
| `floor_lamp` | Đèn cây | — | 60 | 1×1 | floor | 1 | 0 | 3 | | | P0 |
| `big_plant` | Cây lớn | — | 60 | 2×1 | floor | 1 | 0 | 4 | | | P0 |
| `sofa` | Sofa | — | 80 | 2×1 | floor | 1 | 0 | 4 | | retired (not sold) | P0 |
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
| Reward table, caps, fund split | `rules/economy.ts`: `REWARD_RULES`, `focusReward`, `focusXuForDayMinutes`, `fundShare`, `splitReward`, `applyDailyCap`, `withinCountLimit`, `isNewAccount`, `rewardIdempotencyKey` |
| Levels, stars | `rules/progression.ts`: `userLevel`, `xpForLevel`, `SPACE_LEVELS`, `spaceLevel`, `contributedToNextLevel`, `spaceStars` |
| Purchase, voting | `rules/purchase.ts`: `requiresVote`, `votesNeeded`, `voteOutcome`, `checkPurchase`, `recorderCharge` |
| Focus sessions, rhythm, garden | `rules/focus.ts`: `startFocus`, `focusApply`, `focusAdvance`, `focusNextDeadline`, `rhythmPhaseAt`, `workMsBetween`, `focusMinutesByDay`, `treeOutcome`, `zoneRhythmShouldStop` |
| Streak | `rules/streak.ts`: `dayQualifies`, `applyStreakDay`, `displayedStreak`, `streakReward` |
| Participants of a xóm quest | `rules/quest.ts`: `questParticipants` |
| Gatherings | `rules/gathering.ts`: `detectGatherings`, `GATHERING_DEFAULTS` |
| Zone entry, lock, asking to enter | `rules/zone.ts`: `decideZoneEntry`, `knockStatus`, `canKnock`, `KNOCK_TTL_MS`, `lockSurvives` |
| Events | `rules/meetup.ts`: `meetupStatus`, `reminderAt`, `validDuration`, `overlaps`, `isAttendee`, `isOnTime` |
| Permissions | `rules/permissions.ts`: `can`, `PERMISSION_ACTIONS`, `outranks` |
| Backoff | `rules/backoff.ts`: `fullJitterDelay(attempt, {baseMs, capMs, random?})` (WebSocket reconnection, EventBus event redelivery) |
| Limits | `rules/limits.ts`: `CHAT`, `FILES`, `MEETUP`, `INVITE`, `PRESENCE_AWAY_AFTER_MS`, `chatAllowed` |

## NPC interactions (#459)

World controls three residents in enabled team offices. An stays behind the reception counter. Mực walks near the shelves in the quiet reading area. Mây handles games and Radio and must never route into either meeting room, including when renamed. Identify rooms by server ID and map key. Following ends on request, departure, after five minutes, after one idle minute or after waiting 30 seconds outside a restricted room. A requested trip ends after 30 seconds at the destination. Resume wandering when done. Each private quiz uses one generated set of five questions with four choices each. World alone scores one answer per question. A quiz expires after five idle minutes and grants no currency.

Mây retains the original table tennis behavior. The World setting `NPC_SPACE_IDS=*` enables every space. An empty value disables the feature. A comma-separated list restricts it to those space IDs. It walks through accessible areas, avoids reserved rooms, stops to talk with nearby members and releases each idle conversation after 90 seconds. Several members can talk to a resident at once, each with a private thread; following, walking to a room and changing the Radio still serve one member at a time. While Mây walks to the table, waits or plays, only that player can talk to it. Guests cannot interact. On maps with a table, members can invite the NPC without AI or quota. It walks to the north side and plays after its partner joins the south side. Movement and beginner paddle logic run independently of AI. No rewards, room occupancy, recording consent or presence writes accrue to the NPC.

## Change history

- 27/12/2026 — Several members can talk to a resident at once; a table tennis game keeps Mây to its player.
- 21/12/2026 — Split NPC roles, tools and private interaction state (#485).
- 15/12/2026 — Added NPC interactions (#459).

| Version | Date | Change |
|---|---|---|
| 0.1 | 17/10/2026 | First version |
| 0.2 | 18/10/2026 | Added §5.1: what happens in the xóm stays in the xóm, audience of a post (`PostAudience`) |
| 0.3 | 20/10/2026 | §4.3 pass-through ticket expiry 60 seconds; §6.2–6.3 `MemberSettings`, `DeviceSettings` keys per the contract; §4.3 request to enter cancels itself when walking > 4 tiles away (approved by the project owner, see `_decisions.md`) |
| 0.4 | 22/10/2026 | Permission table: invite defaults 100 uses, 7-day expiry (approved by the project owner, see `_decisions.md`) |
| 0.6 | 23/10/2026 | Added §2.3 `joinPolicy`, `maxMembers`; postponed `private` zones and `zone_access` (approved by the project owner, see `_decisions.md`) |
| 0.5 | 23/10/2026 | "Day"/"week" by the user's and the xóm's time zone (§1, §6.5); dropped pair streak and pair quests; xóm quest rewards are given to participants (approved by the project owner, see `_decisions.md`) |
| 0.7 | 03/12/2026 | §2.2: removing access or a role no longer moves a person out of the zone they are in (approved by the project owner, see `_decisions.md`) |
| 0.8 | 07/12/2026 | Permission table: the zone mode is no longer a setting (decided by the project owner, see `_decisions.md`) |
| 0.9 | 12/12/2026 | §4.10 Chat mentions: server validation, private-zone filtering and no DM mentions (decided by the project owner, see `_decisions.md`) |
| 1.0 | 12/12/2026 | §4.10 @all mentions are Owner/Admin only, target the message audience, and produce notifications through the worker (§6.4) (project owner requested, see `_decisions.md`) |
| 1.1 | 12/12/2026 | §2.1–2.2: Owner/Admin no longer bypass a ZoneLock; occupants unlock before leaving; event passes and accepted requests remain valid (project owner decided, see `_decisions.md`) |
| 1.2 | 12/12/2026 | §2.1–2.2: Owner/Admin may target a locked zone with `zone:unlock` from outside; the message without `zoneId` still targets the sender's current zone (coordinator decided, see `_decisions.md`) |
| 1.3 | 12/12/2026 | §4.3: a locked zone with remaining occupants unlocks when none of them may unlock; the empty-zone reason remains `emptied` (project owner decided, see `_decisions.md`) |
| 1.4 | 12/12/2026 | Permission table: `file.restore` (Owner/Admin) for the restore rule already in §4.9 (approved by the project owner, see `_decisions.md`) |
| 1.5 | 13/12/2026 | §7: private xóm radio playlists and management permissions (#322; see `_decisions.md`) |
| 1.6 | 13/12/2026 | §3.8: premium radio discs bought with the xóm fund (F-ECO-10, #429; project owner approved, see `_decisions.md`) |
| 1.7 | 14/12/2026 | §7 shared radio controls (F-GAM-10, owner approved, see `_decisions.md`) |
| 1.8 | 14/12/2026 | Direct Radio track selection (F-GAM-10, project owner, see `_decisions.md`) |
| 1.9 | 14/12/2026 | §3.9: a vote passes early with more than half of the list, or at the deadline with more yes than no and at least 3 yes (fewer in a xóm of under 4 voters); the proposer counts as a yes (project owner decided, see `_decisions.md`) |
| 1.10 | 15/12/2026 | Owned discs in the shared Radio playlist. |
| 1.11 | 15/12/2026 | §3 and §7 align the recorder catalog with the free built-in device in `team_office` (owner decision on #340). |
| 1.12 | 15/12/2026 | §2.1 and §4.9: `file.purge` permanently deletes a file in the trash (Owner/Admin); trashed chat images keep a thumbnail for Owner/Admin (project owner approved, see `_decisions.md`) |
| 1.13 | 15/12/2026 | §4.2: the room chip reads "Nhịp 50/10 · còn 23 phút" (project owner decided, see `_decisions.md`) |
| 1.14 | 21/12/2026 | §2.1 and §5: the recorder goes ahead when someone asks; anyone who refuses is moved out of the zone, no answer counts as consent and only real people count; the video is a speaker view (project owner decided on #482, see `_decisions.md`) |
| 1.15 | 27/12/2026 | §4.4: editing the whole series changes only the occurrences that have not started (F-CAL-02, project owner decided, see `_decisions.md`) |
| 1.16 | 27/12/2026 | §6.1: `focus.autoJoinZoneRhythm` moves from "Not yet in the contract" to the main table (#369; project owner approved 27/12/2026, see `_decisions.md`) |
| 1.17 | 27/12/2026 | §4.2 removes automatic microphone behavior at shared rhythm breaks; §6.1 removes `focus.unmuteOnBreak` (project owner decision, see `_decisions.md`) |
| 1.18 | 27/12/2026 | §6.3: `backgroundImage` (`image:<key>`) moves from "Not yet in the contract" to the main table (F-MED-04, project owner decided, see `_decisions.md`) |
| 1.19 | 27/12/2026 | §7: the shop no longer sells the rug (`rug`, retired) or the radio (`radio`, not sold; the built-in one stays) (project owner decided, see `_decisions.md`) |
| 1.20 | 27/12/2026 | §3 and §7: items can be limited to room kinds; the recorder is sold at 750 Xu, one per meeting room; new floor decorations and prices; bench and sofa retired (project owner decided, see `_decisions.md`) |
| 1.21 | 27/12/2026 | §7: the whiteboard, note board, hall of fame board and projector are no longer sold; the built-in ones stay (project owner decided, see `_decisions.md`) |
| 1.22 | 27/12/2026 | §2: editing items covers bought items and the built-in recorder only; the other built-in items do not move (project owner decided, see `_decisions.md`) |
| 1.23 | 27/12/2026 | §3.6: the wall clock costs 50 Xu (project owner decided, see `_decisions.md`) |
| 1.24 | 27/12/2026 | §4.2: the room chip reads "Nhịp 50/10" without the time left (project owner decided, see `_decisions.md`) |
| 1.19 | 27/12/2026 | F-SOC-01: public profile XP progress, streak, affiliation and skills, plus the 30-day handle change limit (project owner decided, see `_decisions.md`) |
| 1.19 | 27/12/2026 | §5: guest accounts expire 24 hours after creation regardless of activity (F-ACC-02, project owner decided, see `_decisions.md`) |
