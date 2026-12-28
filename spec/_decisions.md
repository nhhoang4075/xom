# Current design decisions

This file lists the design decisions that stand today. A design change is recorded here and reflected in the relevant spec in the same change. The spec describes current behavior; this file records the decisions behind it.

## Explore card avatars (2026-12-28)

The owner replaced the S6 map thumbnail with the space photo or the first letter of the space name so xóms using the same template are easier to distinguish.

## Device check shortcut (2026-12-28)

The owner requested a skip control on S9 so returning members can opt out directly during entry. Previously only device settings exposed `skipPrejoin`. S9 now saves the opt-in on entry, keeping the existing device scope and default of off.

## Documentation and product scope

### Documentation describes the current system only; old material is archived outside the repo (project owner, 27/12/2026)
- Maintained documentation describes the current system. Superseded material is archived outside the repository.
- Spec: `AGENTS.md`, “The spec is the source of truth”; `spec/README.md`.

### `team_office` is the only available space template (project owner, 27/12/2026)
- Build and offer only the current `team_office` template; the other template concepts are out of scope.
- Spec: `spec/00-glossary.md` §2; `spec/01-product.md` F-ADM-01; `spec/12-world.md` §8.

### Guest accounts use an absolute 24-hour lifetime if F-ACC-02 is approved (project owner, 27/12/2026)
- The public-xóm guest flow remains planned; if approved, each guest account expires 24 hours after creation, has no wallet, earns no Xu, and does not count toward gatherings.
- Spec: `spec/01-product.md` F-ACC-02; `spec/02-domain.md` §§2, 3.3, 5; `spec/11-screens.md` S1.

### Direct messages start inside a xóm (project owner, 27/12/2026)
- Profiles have no direct-message action. Members open direct conversations from inside a xóm, and messages follow the recipient’s privacy setting.
- Spec: `spec/02-domain.md` §4.10; `spec/05-api.md` §8; `spec/11-screens.md` S5, S10.

### Profiles list public xóms only (project owner, 24/12/2026)
- A profile’s xóm tab lists only public xóms where that user is a member; it does not reveal unlisted xóm links.
- Spec: `spec/02-domain.md` §5.1; `spec/05-api.md` §8; `spec/11-screens.md` S5.

### Presence privacy uses mutual friends and shared xóms (project owner, 23/12/2026)
- Presence audiences are `everyone`, `friends`, `shared_spaces`, and `nobody`; friends are mutual follows and the default is `friends`.
- Spec: `spec/02-domain.md` §§5, 6.1; `spec/05-api.md` §8; `spec/11-screens.md` S18.

### Remove school or workplace and skills from profiles (project owner, 28/12/2026)
- The owner considers these fields unnecessary. Remove both from account settings, public profiles, API payloads and storage. Keep XP progress, streaks and the 30-day handle change limit from the previous decision.
- Spec: F-SOC-01, S5, S18, user profile and identity schema.

### Profiles show affiliation, skills, XP progress, and streak (project owner, 27/12/2026)
- The profile includes these public fields and limits handle changes to once per 30 days, with a persisted timestamp and `429 rate_limited` response before eligibility.
- Spec: `spec/01-product.md` F-SOC-01; `spec/02-domain.md` §5; `spec/05-api.md` §8; `spec/11-screens.md` S5, S18.

### Muted members receive notice and can unmute themselves (project owner, 27/12/2026)
- Owner/Admin can mute a lower-role member; the host of a live meetup can mute a member or guest in its zone.
- Spec: `spec/01-product.md` F-MED-12; `spec/02-domain.md` §§1, 6.2; `spec/11-screens.md` S10.

## Architecture and data

### Bun, PostgreSQL 17, Redis, R2, Railway, and LiveKit form the deployment stack (project owner, 20/10/2026)
- Use the Bun TypeScript monorepo, PostgreSQL 17, Redis, Cloudflare R2, Railway, and LiveKit Cloud; web uses Next.js, API uses NestJS on Bun, and World uses Bun.serve.
- Spec: `spec/03-architecture.md` §§1–4, 7; `spec/06-data.md` §1.

### Staging deploys from `main`; production deploys from `v*` tags (project owner, 22/10/2026)
- Railway staging tracks `main` with CI gating. Production automatic branch deploys are off; GitHub Actions deploys immutable `v*` release tags.
- Spec: `spec/03-architecture.md` §7.

### `packages/protocol` is the contract source (project owner, 20/10/2026)
- REST, realtime, and BusEvent schemas live in `packages/protocol`; generate OpenAPI, AsyncAPI, and JSON Schema from those contracts.
- Spec: `spec/03-architecture.md` §§1, 3; `spec/05-api.md` §§1, 10; `spec/04-realtime.md` §14.

### Authentication uses EdDSA Bearer access tokens and a refresh cookie (project owner, 20/10/2026)
- Access tokens are 15-minute EdDSA JWTs sent as Bearer tokens. `xom_rt` is an httpOnly refresh cookie, rotated on refresh with a 30-second reuse grace.
- Spec: `spec/05-api.md` §2.

### Idempotency is reserved in PostgreSQL (project owner, 22/10/2026)
- Endpoints with `Idempotency-Key` reserve and store the response in `idempotency_keys`; Xu operations also write a permanent ledger key in the same transaction.
- Spec: `spec/05-api.md` §5; `spec/06-data.md` §§2–4, 8.

### Each database table has one owning service (project owner, 20/10/2026)
- API, World, Collab, and Worker write only their assigned tables, with the documented narrow column and retention exceptions.
- Spec: `spec/03-architecture.md` §5; `spec/06-data.md` §3.

### Personal and xóm time use separate effective time zones (project owner, 23/10/2026)
- Personal daily rules use the user’s effective time zone; xóm rules use `spaces.timezone`. Changes take effect at the next midnight in the currently effective zone.
- Spec: `spec/02-domain.md` §6.5; `spec/06-data.md` §§1–2.

### Account settings, xóm settings, and device settings have separate storage (project owner, 20/10/2026)
- Account settings follow the account, `MemberSettings` belong to one xóm membership, and hardware or layout settings stay in browser storage.
- Spec: `spec/02-domain.md` §6; `spec/10-ui.md` §6.4; `spec/11-screens.md` S18.

### Spec and code-side text use English (project owner, 02/12/2026 and 03/12/2026)
- Code, comments, READMEs, specs, and other Markdown use English; Vietnamese with diacritics is reserved for user-facing product text and the documented exceptions.
- Spec: `AGENTS.md`, “Language”; `spec/00-glossary.md` §1; `spec/10-ui.md` §3.

## Identity, privacy, and access

### Account deletion has a 14-day cancellation window (project owner, 03/12/2026)
- Signing in during the 14-day waiting period cancels deletion; after it, account data is removed according to the retention rules while shared ledger history remains valid.
- Spec: `spec/02-domain.md` §5; `spec/05-api.md` §8; `spec/06-data.md` §8.

### Current template zones are open; private-zone access is separate (project owner, 23/10/2026)
- The current template uses open zones. Private-zone entry uses `zone_access`; a person already inside is not removed when access changes and cannot re-enter without permission.
- Spec: `spec/01-product.md` F-WLD-05; `spec/02-domain.md` §§2.1–2.2; `spec/12-world.md` §4.4.

### A member may open notes in a private zone without entering it (project owner, 27/12/2026)
- Reading a note attached to a private zone does not require `zone_access` and does not grant entry to that zone.
- Spec: `spec/02-domain.md` §2.2; `spec/05-api.md` §8.

### A room lock has no Owner/Admin entry bypass (project owner, 12/12/2026)
- Owner and Admin use the same ask-to-enter flow as other people. A lock opens when the zone empties or when no remaining occupant can unlock it.
- Spec: `spec/02-domain.md` §§2.1, 4.3; `spec/04-realtime.md` §8.

## World, map, and movement

### The current map is 3/4 view on a 32-pixel orthogonal grid (project owner, 04/11/2026)
- Use the 3/4 view, square world tiles, authored map geometry, and per-item collision shapes; the grid is not isometric.
- Spec: `spec/12-world.md` §§1–4.

### `team_office` map data comes from the design exports (project owner, 02/12/2026)
- Generate the current core and render maps from the `design/` layout and collision exports; do not rebuild this template in Tiled.
- Spec: `spec/12-world.md` §§4.1, 4.7.

### World owns movement and advances by tagged ticks (project owner, 02/12/2026)
- World decides positions. Movement inputs target server ticks, each avatar steps once per tick, and walking speed is 160 px per second with normalized diagonals.
- Spec: `spec/04-realtime.md` §3.

### Collision uses drawn item shapes and a 26 × 14 foot box (project owner, 30/11/2026 and 03/12/2026)
- Items carry drawn rectangle, polygon, or circle collision and interaction shapes. Avatars do not collide with each other; the foot box is 26 × 14 px.
- Spec: `spec/12-world.md` §§3, 4.3, 7.

### Elevation changes movement and draw order only where surfaces overlap (project owner, 08/12/2026)
- Movement and pathfinding include elevation; avatars are not visually lifted, and higher surfaces draw over lower ones only where the lower surface remains visible.
- Spec: `spec/12-world.md` §3.2.

### The camera has two pixel-aligned presets (project owner, 27/12/2026)
- Presets are 1× and 2×. Both use the near-level display; there is no fit-to-map or overview preset.
- Spec: `spec/12-world.md` §3.1; `spec/10-ui.md` §6.2; `spec/11-screens.md` S10, L3.

### Zone names stay in the room chip; the map shows lock indicators (project owner, 07/12/2026 and 27/12/2026)
- Do not draw zone outlines or names. Show lock state at the map label anchor and OPEN/CLSD signs beside both meeting-room doors.
- Spec: `spec/12-world.md` §§4.4, 6; `spec/10-ui.md` §6.2.

### The avatar uses three pre-coloured layers (project owner, 02/12/2026)
- Compose `body`, `outfit`, and `hair` sheets without runtime recolouring; the current animation set is idle and walk.
- Spec: `spec/13-avatar.md` §§2–8.

### Table tennis stays top-down and two-player (project owner, 13/12/2026)
- Keep the 1v1 rules, add local aim feedback, practice, and up to eight same-xóm spectators; World remains authoritative for live play.
- Spec: `spec/02-domain.md` §4; `spec/04-realtime.md` §10a; `spec/11-screens.md` S10.

## Collaboration, files, and chat

### Whiteboards use Excalidraw over Yjs; notes use Tiptap (project owner, 08/12/2026)
- Whiteboard documents remain Yjs documents in Collab; notes are rich-text documents and do not use a separate file cabinet.
- Spec: `spec/01-product.md` F-COL-01–03; `spec/03-architecture.md` §§2, 4; `spec/11-screens.md` S11.

### Whiteboard pages and libraries are shared by the xóm (project owner, 12/12/2026)
- One versioned Excalidraw library is shared across the xóm. Saved pages can appear on any board, with at most 30 pages.
- Spec: `spec/02-domain.md` §4; `spec/05-api.md` §8; `spec/06-data.md` §2; `spec/11-screens.md` S11.

### The meeting-room B note board is at tile (22, 4) (project owner, 27/12/2026)
- Place the 2 × 1 note board to the right of the meeting-room B whiteboard; it opens the room’s note flow.
- Spec: `spec/02-domain.md` §§2.2, 7; `spec/12-world.md` §§4.3a, 4.5, 7.1.

### The cabinet is the only shared file store (project owner, 13/12/2026)
- Files use the xóm cabinet; there is no separate purchasable room shelf, per-room capacity, shelf upgrade, or wall-pin feature.
- Spec: `spec/02-domain.md` §4.9; `spec/05-api.md` §8; `spec/12-world.md` §7.1.

### File previews count as opens (project owner, 27/12/2026)
- Previewing or downloading a file records its first open by that reader; the uploader and duplicate opens do not count.
- Spec: `spec/02-domain.md` §4.9; `spec/05-api.md` §8; `spec/06-data.md` §9.

### Chat has space, zone, and direct-message channels (project owner, 20/10/2026)
- Zone recipients come from server position; the client does not send `zoneId`. There is no nearby-people channel.
- Spec: `spec/02-domain.md` §4.10; `spec/04-realtime.md` §9.

### Chat supports up to five images per message (project owner, 14/12/2026)
- Space messages use ordered cabinet file IDs; zone and direct messages use ordered private chat-image IDs. A message cannot mix the two lists.
- Spec: `spec/02-domain.md` §4.10; `spec/04-realtime.md` §9; `spec/05-api.md` §8.

### Feed reactions use the in-xóm emote set (project owner, 24/12/2026)
- Post and comment reactions use the same six icons and order as in-xóm emotes.
- Spec: `spec/00-glossary.md` §§3, 6; `spec/02-domain.md` §5.1; `spec/10-ui.md` §6.2.

## Calendar, focus, and residents

### A repeating meetup stays one series with occurrence exceptions (project owner, 26/12/2026)
- An occurrence can be edited or cancelled separately. Editing a series changes only occurrences that have not started; earlier occurrences retain their details and attendance.
- Spec: `spec/02-domain.md` §4.4; `spec/05-api.md` §8; `spec/06-data.md` §§2, 9.

### Calendar reminders include unanswered invitees (project owner, 27/12/2026)
- Send reminders to people who answered yes or maybe and to invitees who have not answered.
- Spec: `spec/01-product.md` F-CAL-04; `spec/02-domain.md` §4.4; `spec/04-realtime.md` §11.

### One personal `.ics` link covers every xóm (project owner, 27/12/2026)
- It includes viewable events from the previous 90 days, represents repeating occurrences and cancellations, and stops working when account deletion is requested.
- Spec: `spec/01-product.md` F-CAL-07; `spec/05-api.md` §8; `spec/06-data.md` §§2, 8.

### Private live meetups send only receiver-authorized details (project owner, 26/12/2026)
- Receivers without `meetup.view` get the generic private-event form without title or host ID.
- Spec: `spec/02-domain.md` §2.1; `spec/04-realtime.md` §§6, 8.

### A shared-rhythm break never opens the microphone (project owner, 27/12/2026)
- A shared focus rhythm does not automatically turn on a participant’s microphone at break time.
- Spec: `spec/02-domain.md` §4.2; `spec/04-realtime.md` §10; `spec/11-screens.md` S10.

### Joining a shared rhythm follows the account setting (project owner, 27/12/2026)
- `focus.autoJoinZoneRhythm` is `ask`, `always`, or `never`, defaulting to `ask`; the client decides whether to send the join intent.
- Spec: `spec/02-domain.md` §§4.2, 6.3; `spec/04-realtime.md` §10; `spec/11-screens.md` S18.

### Several members can speak to a resident at once (project owner, 27/12/2026)
- Each member has a private thread and quota; resident movement and game actions remain exclusive to one member.
- Spec: `spec/02-domain.md` “NPC interactions”; `spec/04-realtime.md` “NPC interactions”; `spec/10-ui.md` §6.2.

## Economy and items

### Twenty percent of rewards goes to the xóm fund (project owner, 21/10/2026)
- `fundShare(x) = floor((20x + 50) / 100)`: 20 percent, rounded half up. XP and both wallet credits are committed with the reward.
- Spec: `spec/02-domain.md` §3.4; `spec/06-data.md` §4.

### Xu cannot be bought or transferred between people (project owner, 21/10/2026)
- Xu is earned through activity; personal Xu can buy wearables or contribute to the fund, not be sent to another user.
- Spec: `spec/00-glossary.md` §4; `spec/02-domain.md` §§3.1, 3.4, 3.8.

### Item votes count ballots cast (project owner, 14/12/2026)
- A vote passes early with more than half of eligible members voting yes. At 72 hours, it passes with more yes than no and at least `min(3, floor(eligible/2) + 1)` yes votes.
- Spec: `spec/02-domain.md` §3.9; `spec/01-product.md` F-ECO-05; `spec/11-screens.md` L6.

### The built-in meeting-room B recorder is free; purchased recorders cost 750 Xu (project owner, 27/12/2026)
- Purchased recorders are limited to one per meeting room and have no hourly fee; the built-in recorder stays free.
- Spec: `spec/01-product.md` F-MED-11; `spec/02-domain.md` §3.8; `spec/12-world.md` §7.1.

### The shop does not sell the room shelf, radio, rug, bench, or sofa (project owner, 27/12/2026)
- The radio remains built into the coffee zone. The room shelf is not a separate item; retired furniture is not offered for sale.
- Spec: `spec/02-domain.md` §7; `spec/12-world.md` §§4.5, 7.1.

### Whiteboards, note boards, fame boards, and projectors are not sold (project owner, 27/12/2026)
- Built-in boards remain usable; the catalog does not offer these board or projector items for purchase.
- Spec: `spec/02-domain.md` §7; `spec/12-world.md` §7.1.

### Only purchased items and the built-in recorder can be edited (project owner, 27/12/2026)
- Other built-in items stay in their template positions. The built-in recorder can move but cannot be stored.
- Spec: `spec/02-domain.md` §2.1; `spec/12-world.md` §§4.5, 7.3; `spec/11-screens.md` S10.

### Wall art fills two tiles of wall height (project owner, 27/12/2026)
- The wall clock and painting are centered across two wall tiles; the note board footprint is 2 × 1 tiles.
- Spec: `spec/02-domain.md` §7; `spec/12-world.md` §7.1.

### One wearable purchase unlocks every colour variant (project owner, 13/12/2026)
- Bodies and the starter outfit and hair sets are free; paid styles use personal Xu, have no resale or refund, and stay owned permanently.
- Spec: `spec/01-product.md` F-ECO-07; `spec/02-domain.md` §3.8; `spec/13-avatar.md` §7.

### The coffee radio is built in and has equal zone volume (project owner, 13/12/2026)
- The bundled radio is not sold. Everyone in the coffee zone hears it at the same radio volume; it is silent outside the zone.
- Spec: `spec/01-product.md` F-GAM-10; `spec/02-domain.md` §7; `spec/12-world.md` §§4.5, 7.1.

## Media and interface

### Clients connect to LiveKit only for company and active publishing (project owner, 15/12/2026)
- Proximity and zone media rooms connect only while their group has someone present with a microphone, camera, or screen share on, subject to the idle and reconnect rules.
- Spec: `spec/04-realtime.md` §8; `spec/11-screens.md` L3.

### Recording refusals remove the person; silence counts as consent (project owner, 21/12/2026)
- A person who declines is moved outside the zone; no answer by the 60-second deadline counts as consent. A recording stops at two hours and remains available for 30 days.
- Spec: `spec/01-product.md` F-MED-11; `spec/02-domain.md` §4.12; `spec/04-realtime.md` §11a; `spec/06-data.md` §8.

### Camera background effects run on the user’s device (project owner, 27/12/2026)
- Blur and image backgrounds use local media-track processing; camera frames are not sent to the server for effects.
- Spec: `spec/01-product.md` F-MED-04; `spec/02-domain.md` §6.3; `spec/03-architecture.md` §4.

### No names-at-mid-zoom setting (project owner, 27/12/2026)
- The map has two zoom presets only, so the setting `display.showNamesAtMidZoom` does not exist. Names follow the label rules of `spec/12-world.md`.

### The room chip omits shared-rhythm time remaining (project owner, 27/12/2026)
- It shows “Nhịp 50/10” or “Nghỉ”; the dock clock still counts down.
- Spec: `spec/10-ui.md` §6.2; `spec/11-screens.md` S10.

### The wearable screen has two tabs (project owner, 27/12/2026)
- S19 uses “Đã sở hữu” and “Cửa hàng”; the preview stays fixed while the item list scrolls, and owned styles remain visible in the shop.
- Spec: `spec/01-product.md` F-ECO-07; `spec/11-screens.md` S19.

### Map pings use an exclamation mark and a controllable sound (project owner, 14/12/2026)
- A one-shot ping works in a room or lobby, displays a pixel exclamation mark for three seconds, and plays the device-controlled two-note chime; G pings the tile under the pointer.
- Spec: `spec/00-glossary.md` §6; `spec/04-realtime.md` §§6–7; `spec/10-ui.md` §6.2; `spec/11-screens.md` S10.

### The profile has no message button (project owner, 27/12/2026)
- A direct message starts only inside a xóm, in the "Trực tiếp" channel. Lives in `11-screens.md` S5.

### Space creation offers two templates (project owner, 27/12/2026)
- The picker (S7) shows the team office and the club house; the classroom row and shared house are not shown. Lives in `11-screens.md` S7.

### Post photos load through a signed URL (project owner, 27/12/2026)
- `GET /post-photo-urls/*key` returns the signed read URL as JSON, because the browser sends `Origin: null` after the cross-origin redirect of `GET /photos/*key`. Lives in `05-api.md` §8.

### Explore page: name search only, no guest button (project owner, 27/12/2026)
- S6 has a search box by xóm name only. The three filters and the "Vào xem" button are removed, because guest access is dropped and disabled controls made the page look unfinished. Lives in `11-screens.md` S6.

### Wall items and floor items do not block each other (project owner, 28/12/2026)
- A wall item can hang above a floor item and a floor item can stand under a wall item; overlap is checked only between items of the same placement. Built-in template furniture and wall decor still block. Rule in `packages/core/src/rules/item-placement.ts`.

### The profile shows when two people are friends (project owner, 28/12/2026)
- `Profile` carries `followsMe`; S5 shows a "Bạn bè" badge when both follow each other. Lives in `05-api.md` and `11-screens.md` S5.

### Bans and reports (project owner, 27/12/2026)
- F-ADM-05 is built now. The owner left the three open points of #113 to the implementer, within the current spec and with one writer per table.
- `GET /spaces/:spaceId/bans` returns `SpaceBan`, because a banned person is no longer a member and unbanning needs a list. A ban also works on a person who is not a member, so that it can cancel a pending `JoinRequest`.
- Removing a reported message uses the existing message deletion of api, which publishes `chat.removed` to world. There is no new writer of `chat_messages`.
- `files.hidden_at` is written only by api. Three open reports from three people, or one from an Owner/Admin, set it; the decision clears it. A hidden file is 404 for everyone except the Owner/Admin.
- `Report.targetPreview` shows the reported content in the queue. `ResolveReportRequest` has no note, because no column stores one and no screen shows it.
- Reports without a xóm (direct messages, people, xóm, posts outside a xóm) are stored for system administration, which has no screen yet.
- Spec: `spec/02-domain.md` §§4.9, 5; `spec/05-api.md` §8; `spec/06-data.md` §9; `spec/11-screens.md` S14.
