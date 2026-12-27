# Decisions made (input for spec v0.1)

> The coordinator's working file: gathers every decision made with the project owner (Hoàng) through PRD v1.0, docs v2 and the discussions. The official spec lives in the files `0x-…md`, `1x-…md`. Once the spec reflects everything, this file is only history.
> Figures marked "(proposed)" are sensible defaults, rebalanced after beta.

## No automatic microphone at shared rhythm breaks (project owner, 27/12/2026)

- **Original:** `02-domain.md` §4.2 and `UserSettings.focus.unmuteOnBreak` allowed the web to open a joined person's microphone during a shared rhythm break and close it when the break ended.
- **Decided** (project owner nhhoang4075, 27/12/2026, verbatim): “Bỏ cái mở mic đi, không làm cái đến nghỉ tự mở mic”. Xóm no longer opens anyone's microphone at break time.
- **Reason:** No reason was given beyond the owner's choice.

## Entering a friend's xóm from the home page (project owner review 27/12/2026, PR #551)

- **Original:** `11-screens.md` S4 says a click on an online friend enters their xóm, but `05-api.md` returned only `spaceName` from `GET /me/friends/online`, so the web had no xóm to enter.
- **Decided** (project owner nhhoang4075, review on PR #551): each entry also carries the xóm ID, only where the name is already returned.
- **Design:** `spaceId` and `spaceName` are both null when the xóm is hidden from the caller. The web then links to the friend's profile.

## Applying the focus visibility setting to live avatars (project owner approved 27/12/2026)

- **Original:** world read `privacy.showFocusing` only when the player joined, so turning it off during a focus session left the focusing state visible to others until the player re-entered. `04-realtime.md` had no BusEvent for a changed setting.
- **Decided** (project owner nhhoang4075, 27/12/2026): add the BusEvent `privacy.changed` (`userId`), published by api; world reloads the stored value and updates the live presence activity.
- **Reason:** the setting takes effect at once, in the same way as `look.changed`.

## Private live events over realtime (project owner review 26/12/2026, PR #518)

- **Original:** `02-domain.md` §2.1 lets only the host, invitees, Owner and Admin view an `invited` event, others see "Sự kiện riêng" and the time. `04-realtime.md` sent the full event to the whole space and its schema could not express the generic form.
- **Decided** (project owner nhhoang4075, review on PR #518): the server sends the generic form to people who may not view the event.
- **Values chosen by the implementer:** a new schema `ActiveMeetup` with `title` and `hostId` null in the generic form, instead of a Vietnamese string in the message; `meetup:starting` keeps `MeetupBrief` because only people who answered receive it. `PROTOCOL_VERSION` becomes 8 because an older client rejects a snapshot with null there.

## Reminder point and occurrence of a reminder (project owner approved 27/12/2026)

- **Original:** `06-data.md` had no record of when the time of an event was last changed, only `updated_at`, which every edit moves; `meetup.reminded` named the event but not which occurrence.
- **Decided** (project owner nhhoang4075, 27/12/2026, comment on PR #527): "Project owner approved (27/12/2026) the spec additions of this PR: the `time_set_at` column and `startsAt` in `meetup.reminded`."
- **Design:** `meetups.time_set_at` (`0045_meetup_time_set_at`) holds when the time of the event was last set, and `timeSetAt` of a `MeetupException` does the same for one occurrence. Recovery after an outage skips an occurrence only when its time was set after its reminder point, so a title edit no longer drops a reminder. `startsAt` in `meetup.reminded` names the reminded occurrence, so `meetup:starting` shows its own title, room and time.
- **Reason:** the owner's review of #527 (26/12/2026) asked for both: a title edit while the worker was down dropped the recovery, and two occurrences close together could show the wrong one.

## Editing or cancelling one occurrence of a repeating event (project owner approved 26/12/2026)

- **Original:** F-CAL-02 and `02-domain.md` §4.4 ask for editing "only this one" (an exception) or "the whole series", but `06-data.md` had no column to store an exception and `05-api.md` no way to name one occurrence. #519 therefore first shipped with whole-series edits only.
- **Decided** (project owner nhhoang4075, 26/12/2026, review of #519): "**editing or cancelling a single occurrence is approved**, with the new columns it needs." The same review asks for the monthly repeat in the create dialog, and for the xóm's time zone both in the dialog and in the expansion: "Use the space time zone for both."
- **Design:** `meetups.exceptions` holds one `MeetupException` per changed date (only the fields that differ, or `cancelledAt`), and `meetups.series_starts_at` joins `series_ends_at` so that range queries still find an occurrence moved outside the original series. `PATCH` and `DELETE /meetups/:meetupId` take `?occurrence=YYYY-MM-DD`, the start date of the occurrence before any change. A series stays one row, so an exception shares its RSVPs (`06-data.md`: answers are for the whole series), comments and invitees.
- **Values chosen by the implementer:** an exception survives an edit of the whole series while its date is still in the series, and is dropped otherwise; fields it did not change follow the series. `GET /meetups/:meetupId` takes `?occurrence=` too, because the same owner asked (re-review of #519, 26/12/2026) that a link from the home page carry its occurrence. An occurrence that is over, or already cancelled, cannot be changed. Occurrences of one series may not overlap each other. Visibility, invitees and the repeat rule belong to the series. api publishes `meetup.updated` for both a single edit and a single cancellation; `meetup.cancelled` keeps meaning the whole event.
- **Alternative not taken:** one `meetups` row per exception (`series_id`, `occurrence_date`): every query on `meetups` would have to know that such a row is not an event of its own, and RSVPs would need redirecting to the series.

## Personal `.ics` link details (F-CAL-07, project owner confirmed 27/12/2026)

- **Already in the spec:** F-CAL-07 asks for a one-way link that can be changed; `05-api.md` §8 has the three endpoints, 60 requests/hour/token, and §3 answers 410 for a rotated link. Neither says how the token is stored or what the feed contains.
- **Decided** (project owner nhhoang4075, 27/12/2026, comment on PR #554, confirming the choices made on 26/12/2026 for issue #383):
  - New table `calendar_feeds` keeps the SHA-256 of the token. The token is an HMAC of the row ID made with the existing `REFRESH_TOKEN_SECRET` under its own label, so the link can be shown again without storing it and without a new environment variable. Changing that secret gives a user a new link the next time they open the dialog.
  - One link covers every xóm of the user. It holds each event the user may view, whatever their RSVP, from 90 days ago onwards. A cancelled event is sent as cancelled.
  - The link stops working as soon as the account asks to be deleted.
  - A repeating event is listed once per occurrence, with its changes and cancellations. Each entry keeps the original date of the occurrence in its `UID` and in its link.

## Connect to LiveKit only when someone has media on (project owner decided 15/12/2026)

- **Original:** the entry below: near someone in the lobby, or with someone in the zone, the client stays connected even when nobody has the microphone, camera or screen share on.
- **Problem:** two people sitting near each other with everything off still spend two LiveKit minutes every minute.
- **Decided** (project owner nhhoang4075, 15/12/2026, "Làm thêm cách đó", on the proposal "chỉ kết nối khi trong nhóm có ít nhất một người bật mic, cam hoặc chia sẻ màn hình", accepting that turning the microphone on is heard only after a second or two): a room is joined only when, on top of the rule below, someone in the group (the person near in the lobby, anyone in the zone, or the user) has media on. Media on is reported by the client with `media:set_publishing`; world keeps it on the avatar and sends `media:publishing_changed` to the space.
- **Values chosen by the implementer:** media on means microphone or camera on with a grant that allows publishing, or a screen share started; an idle client reports off; a dropped connection turns it off and it stays off during the 30 second grace; a screen share started while waiting connects first, then shares.
- **Lost:** the first words after turning the microphone on wait for the connection; whether someone has media on is visible to the whole space (it was already visible to people in the same room).

## Connect to LiveKit only when someone is there (project owner decided 15/12/2026)

- **Original:** `04-realtime.md` §8 Media: the client joins `space-{spaceId}` right after `space:snapshot` and `zone-{zoneId}` on entering a zone, and stays connected the whole time the tab is open, even alone.
- **Problem:** LiveKit Cloud bills connected minutes per participant whether or not the microphone or camera is on. The free plan's 5,000 minutes ran out on 15/12/2026 although people mostly sat alone with the tab open.
- **Decided** (project owner nhhoang4075, 15/12/2026, "Làm 1, 2, 3 đi"): (1) join the space room only while another avatar in the lobby is near (< 3 tiles to start, up to 3.6 tiles to stay); (2) leave when idle or the tab is hidden: 10 minutes without activity on a visible page, 2 minutes on a hidden one, never while sharing the screen or recording; reconnect on return; (3) join a zone room only with at least one other person in the zone, or while that zone's recorder is pending or recording. After the rule stops holding the client stays 30 seconds before leaving. The server keeps granting both rooms as before, so tokens, renewal, recordings and server-side removal are unchanged.
- **Values chosen by the implementer:** 30 second linger, 10 minute visible idle (same as the `away` presence), 2 minute hidden idle; activity includes speech heard or spoken so a quiet listener in a live call is not dropped.
- **Lost:** the first word after walking up to someone waits for the connection (about a second); someone alone in a room cannot test their microphone through LiveKit.

## Owned discs in Radio (project owner, 15/12/2026)

Extend local disc listening to shared playback on request. Reference the unlock in the existing Radio timeline so adding a disc keeps playback aligned and never duplicates a purchase or consumes a private upload slot.

## Live RSVP counts for calendar meetups (project owner approved 15/12/2026)

- **Original:** spec/04 defined no realtime path for RSVP counts.
- **Decided:** api publishes `meetup.rsvp_changed` after saving an RSVP, with the updated counts; world broadcasts `meetup:rsvp_changed` to the whole space; the answer list continues to reload over REST. The new realtime message is additive under spec/04 §14, so `PROTOCOL_VERSION` stays 6. Meetups with `visibility = invited` are not broadcast, so people who may not see them never receive their counts (a security review finding on #457); their counts load over REST.
- **Who:** project owner, 15/12/2026: “ok làm đi”.
- **Reason:** F-CAL-03 requires answer counts to update within 2 seconds for everyone with the space open.

## Curated disc playback (project owner, 15/12/2026)

The owner chose AAC at 160 kbps for smaller streams and MP3 for compatibility. Encode both directly from the source to avoid another lossy conversion. Keep the original MP3 URL for older clients. The shop plays the authorized full recording for owners of a disc using the existing stream endpoint.

## Calendar and direct conversation navigation (project owner, 14/12/2026)

The owner requested a month view alongside the weekly list so people can browse dates across weeks. Keep the weekly list as the default, remove the redundant week caption and mark dates with events in the month grid. The owner also requested hiding the three channel tabs inside an open direct conversation to reduce clutter. Use the same header back action as calendar details and restore the channel picker on the thread list.

## Phase A reward recovery (project owner approved 12/12/2026, PR #278)

- **Original design:** the spec had reward ledger idempotency, per-reason Redis caps and an activity stream. It did not define durable zero-Xu decisions, gathering recovery, saved whiteboard update evidence, a pending zone exit flag, or the additional Redis keys.
- **Approved design:** `reward_examinations` records zero-Xu decisions, `gathering_checks` tracks closure through completion, `collab_reward_updates` persists the evidence used by reward rules, and `zone_visits.left_bus_pending` lets World resume publication. Redis reserves the shared `cap:{userId}:{yyyymmdd}:coins` counter with per-reason counters and `:retained` mirrors and records each reservation under `cap:{idempotencyKey}:receipt`. `bus:activity:published:{busEventId}` prevents repeated publication for producers that opt in.
- **Reason:** redelivery can resume from the last committed step without granting the same reward again. Stable event and reward identities support future reward reasons. Hourly cleanup bounds the volume of completed records with 30 days of retention, beyond the normal BusEvent replay window. Gathering retries back off from 5 seconds to 5 minutes so pending work is recoverable without a constant failure loop.

## Gathering check deadline (project owner requested 12/12/2026, PR #278 follow-up)

- **Original design:** gathering checks with failed processing could retry indefinitely. A failure loading the check skipped the existing retry schedule.
- **Decision:** the project owner requested the same bounded backoff for the first read and explicit, logged abandonment before Redis receipts expire. The worker uses five days from the recorded zone exit. A gathering reward reservation also expires five days after the gathering ends, including when a whiteboard update rediscovers that gathering. [Owner decision](https://github.com/nhhoang4075/xom/pull/278#issuecomment-7649135226)
- **Reason:** a fixed activity timestamp prevents repeat delivery or rescheduling from extending the deadline. The three-day margin below the eight-day retention covers shared daily counters created earlier for the same local date, including dates that repeat when a user's effective time zone moves west. Redis checks the deadline before reserving so a reconnect cannot create a new receipt for expired work.
- **Owner clarification (13/12/2026):** the deadline ends admission. A retry can read a retained receipt and settle it without incrementing counters, or resume publication from the committed ledger. The worker logs abandonment only for work that can no longer be admitted or recovered. [Owner review](https://github.com/nhhoang4075/xom/pull/352#issuecomment-7668088027)

## Phase B fund publication (Nguyễn Huy Hoàng approved 13/12/2026, PR #353)

- **Original design:** API and worker publish `wallet.changed`, and worker publishes `space.level_changed` for World to broadcast. The spec set a five-second level update target without defining recovery between the ledger commit and event publication.
- **Approved design:** API records one `wallet_changes` row for each posting in a manual contribution, in the contribution transaction. Both manual contributions and reward fund shares record any level increase in `wallets.pending_space_levels` under the fund wallet lock. Migration `0030_phase_b_fund` backfills the fund's `lifetime_earned` from `fund_share` and `fund_contribution` without queuing historical level increases. API publishes the pending wallet changes and worker publishes the queued level increases in order. Both poll PostgreSQL at startup and every second and clear pending work after Redis acknowledges the stable BusEvent ID.
- **Rationale:** A committed posting can resume publication after a crash or lost acknowledgement. Atomic EventBus deduplication covers overlapping publisher attempts within the Redis retention window. An outage can delay live delivery beyond five seconds. World reconnect snapshots use the committed level.
- **Reference rollout order:** Pause old fund writers before applying the migration. Activate upgraded World with the level subscription before resuming upgraded API and worker on the shared Redis EventBus. This avoids credits from writers that cannot queue transitions and events acknowledged by World instances that cannot forward them. [Owner approval](https://github.com/nhhoang4075/xom/pull/353#issuecomment-7674403403) · [Approved proposal](https://github.com/nhhoang4075/xom/pull/353#issuecomment-7669416414)
- **Rollout exception (project owner decided 13/12/2026):** Railway deploys api, World and worker independently on the first rollout. The api pre-deploy step applies migration `0030_phase_b_fund`; it does not serialize the other services. During that rollout a live level-up notification may be lost, and connected clients may show the previous level until their next snapshot. REST, snapshots and the ledger stay correct. [Owner decision](https://github.com/nhhoang4075/xom/pull/353#issuecomment-7675492422)

## Database schema readiness (Nguyễn Huy Hoàng requested 14/12/2026, PR #444)

- **Original approach:** Worker and World waited for the schema objects introduced by the Phase B fund migration.
- **Decision and reason:** Both services wait for the latest migration shipped in their own image to commit. This covers future migrations automatically when Railway starts the services independently. The API pre-deploy step continues to own migration execution. [Owner review](https://github.com/nhhoang4075/xom/pull/444#issuecomment-7695713283)

## Phase C direct purchases (Nguyễn Huy Hoàng approved 14/12/2026, issue #108)

- Dũng owns the purchase implementation. Biên's read-only PR #277 is a separate prerequisite.
- Until voting ships, the API returns 409 `vote_required` for an item priced above 500 Xu. It writes no ledger entry, changes no balance, and creates no item or vote.
- The server validates placement supplied at purchase time and World announces the placed item to the whole xóm. A purchase without placement creates a stored item. The map editor and taking items out of storage are deferred. [Owner decision](https://github.com/nhhoang4075/xom/issues/108#issuecomment-7701496628)
- **Placeable decor** (project owner nhhoang4075, 27/12/2026, comment on PR #541): `potted_plant`, `floor_lamp`, `big_plant`, `bench` and `sofa` can be placed on the `team_office` map, the only template that will be built. **Shape values chosen by the implementer (proposed):** a rectangle inset 2 px from each side of the footprint, from y = 4 to y = 24 (world px from the bottom left). The server uses the shapes to validate a placement; World does not yet block movement with purchased items.

## Product scope

- **Casual table tennis (#319–#321, requested 12/12/2026):** the existing `team_office` pantry table gains a press interaction at each end. The requester identified the existing table by screenshot and asked to implement all three issues. The original item had only drawing and collision. The arcade rules and short reconnect grace give members a quick way to play together using the existing World connection. See 12 §4.3a and 04 §10a.

- **Coffee radio rollout** (requested on 12/12/2026, #322–#324; project owner approved 13/12/2026: "For now, make it a built-in item in the coffee room so no purchase is required."): the initial spec made the 120 Xu radio available through the shop. Add one built-in radio to the existing `team_office` coffee zone so members can use shared music there immediately, without buying it. Keep the catalog price for other placements. Until the purchased art arrives the radio is drawn as a placeholder: a 1×1 tile marker and a ring showing the two-tile reach.
- **Coffee radio music: licensed Pixabay audio, not YouTube** (project owner approved 13/12/2026, #323: "Yes, I think this approach is better than YouTube."; default track: "I’ll use this track for now."): the radio plays audio files with an HTML audio element synced to the world `startedAt`. The default `coffee_lofi` track is "Chill Lofi" by ZephiraMusic under the Pixabay Content License, credited in 02 §"Radio stations". The license forbids distributing the files on their own, so they use hashed names, no directory listing and no download link.

- Xóm is a **space for a group's daily life**, not only for studying: focused work, meetings, projects, having fun together, events. **No naming or feature that narrows it to studying.**
- Personas (PRD v1): An (student, friend group), Vy (club lead, workshops of 30–40 people), Thầy Hùng (lecturer, student office hours). Plus: a project/work team.
- Out of scope: native app, 3D/VR, writing our own SFU, real-money payments.
- Original PRD v1 (summary + HTML): `docs/_source/prd-v1.html`. PRD v2 (gamification, tech stack, infrastructure): `docs/index.html`. Architecture: `docs/kien-truc.html`. 16 stack study docs: `docs/stack/*.html`.
- PRD v1 goals: entering a room < 30 seconds; 50 people/space, 200 concurrent system-wide; p95 position latency < 150 ms; video appears < 3 seconds; 60 FPS with 50 avatars on a mid-range laptop; ≥ 95% of calls connect.
- PRD v1 features (P0/P1/P2) are still kept, except what is replaced below: social network (profile, follow user/space, post, recap, feed, notifications, search), 2D world (Tiled, collision, private/quiet zones, interactive items, stage, emotes, map editor, following another person), video (proximity, zone, prejoin, MediaPipe background blur, screen share, AR filters P1, opt-in focus measurement P1), collaboration (tldraw whiteboard, Tiptap notes, version history P2), space administration (create from template, roles owner/admin/member/guest, moderation, statistics).

## Stack (decided)

- Bun workspaces monorepo; TypeScript strict; Biome; `bun test`; Playwright E2E; k6.
- Web: Next.js + React + CSS Modules (Tailwind dropped 07/12/2026, see below) + TanStack Query + Zustand, running on **Railway** (Singapore, same private network as api and world), Cloudflare proxy in front caching static files. **Changed by the project owner on 20/10/2026**; the first version chose Cloudflare Workers (`@opennextjs/cloudflare`). Reason: Xóm's web mostly runs in the browser, the heavy parts (WebSocket to world, REST to api) still go to Railway Singapore, so running the web at the edge gains little; Railway gives a full Node/Bun environment, no need for the OpenNext adapter and Wrangler, one platform for every app. In exchange: a fixed monthly cost instead of a per-request plan.
- Game: **Phaser 4.2.1** + **Tiled** (orthogonal JSON maps). Base layers use `TilemapGPULayer`; WebGL required.
- API: **NestJS running on Bun** + Drizzle. Input/output checking with the function `contract(operationId)` (`apps/api/src/contract.ts`) reading the endpoint table of `packages/protocol`; OpenAPI/AsyncAPI/JSON Schema generated from `packages/protocol` by the `contracts/` generator. **nestjs-zod and @nestjs/swagger are not used** (project owner decided 20/10/2026; the first version chose these two libraries). Reason: keep a single contract source, `packages/protocol` (swagger generated from controllers would become a second source); nestjs-zod 5.5 only supports Nest 10–11 while api runs Nest 12; the `validation_failed` error format per `05-api.md` §3 already exists. Weak points that must be fixed (#54): types are hand-written `<T>`, and a handler can forget to call `contract()`. Controllers are thin; use cases are pure functions in `packages/services`; ports are wired with DI tokens (`{ provide: MEDIA, useFactory: createMedia }`).
- World: `Bun.serve` WebSocket, MessagePack, tick 15 Hz.
- Collab: Hocuspocus 4.7 (`Hocuspocus` class + `Bun.serve` + `crossws`), Yjs, tldraw, Tiptap (tldraw replaced by Excalidraw, see "Whiteboard library: Excalidraw instead of tldraw"). Stores `collab_docs(name text pk, kind, yjs_state bytea, text_preview, updated_at)`; debounce 2000 ms, maxDebounce 10000 ms.
- Worker: reads Redis Streams (EventBus, consumer group); BullMQ only for internal jobs.
- Data: PostgreSQL 17, Redis, Cloudflare R2. Media: LiveKit Cloud (fallback Cloudflare Realtime). Turnstile against bots.
- Infrastructure: Railway (web, api, world, collab, worker, Postgres, Redis; region Singapore; private network), Cloudflare DNS/proxy/R2, LiveKit Cloud. Sentry. 3 environments: local (fake adapters, no network needed), staging, production.
- Ports (12 + 1): MediaProvider, MediaClient, Recorder, ObjectStore, HumanCheck, IdentityProvider, Mailer, Notifier, EventBus, JobQueue, LlmProvider (optional), Clock, **FileScanner** (new, built after beta).
- Other languages (Go/Python) take part through `contracts/` (OpenAPI, AsyncAPI, JSON Schema); EdDSA JWT, public key at `/.well-known/jwks.json`.

## Code structure and naming (project owner decided 20/10/2026)

The detailed file placement rules are in `AGENTS.md` ("Where to put files"). The move: #42.

- **Modules of `packages/core`** (project owner chose 20/10/2026, item S9 in #46): rules by domain live together in `core/src/rules/` (`zone.ts`, `focus.ts`, `economy.ts`, `permissions.ts`…), without separate directories `zones/`, `focus/`, `economy/`, `proximity/` as in the first version of `03-architecture.md` §3. Reason: `02-domain.md` already points at `core/src/rules/*` as the machine-readable contract of the rule tables, so every rule in one place is easy to cross-check; proximity is the job of `sim`. The table at 03 §3 has been fixed.
- **Choosing adapters by env** (project owner chose 20/10/2026, item S7 in #46): one shared factory in `packages/adapters` (reads env, picks the real or fake adapter); apps only call the factory. The first version of `03-architecture.md` §3 said each app has its own `runtime.ts`. Reason: api, world (and later worker) need the same way of choosing; one copy per app duplicates code and drifts easily. The table at 03 §3 has been fixed.
- **The web's optimistic helper** is in `apps/web/src/hooks/` (per the web directory tree above); the path at `10-ui.md` §6.3 has been fixed. The sentence "built on `useOptimistic`" is not changed yet, awaiting the decision on item D15 in #46.
- **The shared directory** of every package is named `shared/`. No generic file names (`common.ts`, `utils.ts`, `helpers.ts`, `http.ts`, `system.ts`, `runtime.ts`); a file name states its responsibility. `packages/protocol/src/common.ts` is split into `primitives.ts` (basic types) and `registry.ts` (`named`, `contractRegistry`).
- **`apps/api/src`** is divided by feature, each feature one NestJS module: `auth/`, `me/`, `spaces/`, `users/`… (controller + `*.module.ts`); infrastructure in `shared/` (`errors.ts`, `contract.ts`, `cookies.ts`, `write-guard.ts`, authentication guard). `main.ts`, `app.ts` at the root; `config.ts`, `tokens.ts` in `config/`. `http.ts` is split up completely.
- **Wiring ports in api per `03-architecture.md` §4**: one DI token per port (`DB`, `CLOCK`, `IDS`, `MAILER`, `IDENTITY`, `TOKEN_SIGNER`…), drop the combined token `DEPS`; a controller `@Inject`s exactly the ports it needs then composes the object passed to the use case. Use cases in `packages/services` still receive ports through one parameter object (services do not import Nest; world and worker call the same use case), but declare **exactly the part they use** (`Pick<Deps, …>`), not the whole `Deps`.
- **`packages/services/src`** is divided by domain: `auth/`, `users/` (profile, settings in separate files), `spaces/` (xóm, members, invites), `world/` (use cases world calls), `economy/`, `social/`, `shared/` (`deps.ts`, `errors.ts`).
- **World reads and writes the DB through `packages/services`** (per `03-architecture.md` §4), removing `apps/world/src/persistence.ts` and the query part of `profile.ts`. Permission rules (such as `checkDm`) are in `packages/core/src/rules`.
- **`packages/db/src/queries`** keeps only queries without business rules. Rules move to `core`; the use cases for wallet locking, purchase, reward (`services/economy`) and reading the feed (`services/social`) move out of `db`. Only the core copy of `splitReward` remains.
- **`apps/world/src/world.ts`** is split: `server.ts` (connections), `space-runtime.ts` (the SpaceSim of each xóm, tick, delta), `membership.ts` (re-checking members). The runtime class is renamed `WorldServer` (does not clash with the DTO `World`). Constants with figures in the spec move into `packages/core/src/rules`; technical constants sit at the top of the file that uses them.
- **`apps/web/src`**: `app/` (pages), `providers/` (Context + accompanying hooks), `hooks/` (reusable hooks not tied to a provider), `components/` (Xóm's components used on several pages), `lib/api/` (REST client), `lib/world/` (WebSocket client, model, input), `lib/` (pure functions without React). Leave room for `stores/` (if Zustand is used), query hooks in `hooks/` (if TanStack Query is used), `packages/world-view` replacing `map-canvas.tsx` (Phaser), per the web stack decision.
- **A page file** contains only its own layout JSX, declares no other components. A component belonging to one page is in `app/<route>/_components/`; when a second page uses it, move it up to `components/`.
- **DTO types** are exported by `@xom/protocol`, with the same name as the schema: responses and server-sent messages are `z.output`, requests and client-sent messages are `z.input`. Remove `packages/services/src/dto.ts` and the `Dto` suffix in the web. Places receiving an already checked request (services, after `contract()`) use `z.output<typeof X>` because for a request with `.default()` the checked type differs from the sending side's type; no second name is exported (project owner decided 20/10/2026).
- **Adapters**: a directory per port, a file per implementation (`mailer/resend.ts`, `mailer/console.ts`, `token-signer/eddsa.ts`, `clock/wall-clock.ts`, `clock/fake.ts`).
- **One name, one source**: enums, rule constants, error codes, types are defined only once, other places import them.
- **File names** in kebab-case (`member-panel.tsx`), components in PascalCase. Tests are in `test/` with subdirectories matching `src/`.

## Order of building the web stack (project owner decided 20/10/2026, #44)

The stack stays as in section "Stack (decided)"; this section decides **when** and **how far it is used**.
- **TanStack Query** for REST data, done right after the web part of #42 and before #49. The optimistic helper (10-ui §6.3) is written on `useMutation` with `scope` (saves of the same resource run one after another); the sentence "built on `useOptimistic`" is decided at D15 (#46).
- **Zustand** for rarely changing UI state (panels, chat, connection state, request-to-enter cards, online), in `apps/web/src/stores/`. Avatar positions (15 Hz) **do not go through React**: Phaser reads straight from the world model every frame. Done together with Phaser.
- **Phaser 4 + Tiled** (`packages/world-view`, the first Tiled map, `maps:build`): done after the restructuring #42. The purchased art has not arrived (payment is pending), so use placeholder pictures (colour tiles, simple sprites) with the same size and layer structure to swap in the real art later without changing code.
- **Deploy**: set up staging after #55; web, api and world all go to Railway (see section Stack). Deploy branch: see section "Staging and production deploy branches".
- **`apps/worker`** is set up when building Xu rewards (F-ECO-02, bringing Redis and EventBus); **`apps/collab`** when building the whiteboard and notes.
- **Playwright E2E, k6, Sentry**: left for later, focus on building features first. While there is no E2E yet, every restructuring PR must hand-test the main flow (sign in, create a xóm, enter the xóm and walk around, F5 then keep walking).

## Code diverging from the spec: item-by-item decisions (approved by the project owner 20/10/2026, #46)

Items marked "change the spec" had the spec fixed in the same PR; items marked "fix the code" have an issue.
- **A9 member order**: change the spec. The member list is an exception to the "newest first" convention, returning **oldest first** (name board: the creator and early joiners at the top). **Cursor**: fix the code per `05-api.md` §4 (#65) (base64url `(sortKey, id)` signed with HMAC using a separate key, no expiry); do not use `TokenSigner` (after #55 it signs authentication JWTs).
- **D13 `MemberSettings`, `DeviceSettings`**: the spec contradicted itself from the first version (02 §6.2–6.3 differs from 05 §3). Take 05 §3 and the contract as the reference, like `UserSettings`; `muteSpace` keeps the meaning of the old `muted`. Keys with product meaning that are still missing (`micOnJoin`, `camOnJoin`, `skipPrejoin`, `noiseSuppression`, background image, radio/effects volume) are added when the feature is built (table at 02 §6.3).
- **D14 paths**: inside a xóm use `/s/:spaceId` (change spec 11): a slug exists only from space level 3 so it cannot be the main path; for a xóm with a slug, `xom.app/<slug>` redirects. Page `/` stays per the spec (S1 landing, anyone gets in): fix the code when building S1, what is currently at `/` moves to `/home`.
- **D15 optimistic helper**: change spec 10 §6.3 to "built on TanStack Query's `useMutation` + `scope`" instead of `useOptimistic`: `useOptimistic` only shows a temporary value within one action, it does not queue saves of the same resource (rule 2 of §6.3).
- **A7 magic link verification page**: the spec contradicted itself (05 §9 `/login/verify`, 11 `/auth/verify`); choose `/auth/verify` per the screens spec, fix 05.
- **D11 pass-through ticket expiry**: the spec contradicted itself (02 §4.3 2 minutes, 04 §8 60 seconds); choose **60 seconds**: the requester stands right by the door (≤ 2 tiles), a short ticket means the locked door is "open" for one person only briefly. Fix 02.
- **Asking to enter requires standing near the door**: keep as in the spec (press ask when ≤ 2 tiles from the boundary; going farther than > 4 tiles cancels the request by itself) so people in the room see who is waiting, mass requests from afar are blocked, and a request always matches a person standing and waiting. The spec contradicted itself on the self-cancel distance (02 §4.3 > 3 tiles, 04 §8 > 4 tiles); choose **4 tiles** so a waiting person who shifts a few steps is not cancelled unfairly. Fix 02.
- **R11 300 ms intent expiry**: add to 04 §3 (on network loss the avatar stops by itself; other clients need to know to repeat ≤ 100 ms).
- **R12**: add to 04 §8 at most 3 requests to enter per 5 minutes per zone (each request notifies the whole room); add to 04 §2 the exception that a frame > 16 KB is closed by the runtime (1009) without `connection:closing`.
- **A8 CSRF protection**: remove `writeGuard` for all requests; add to 05 §2: cookie-receiving endpoints (`/auth/refresh`, `/auth/logout`) require a valid `Origin` (`staging.xom.app` and `xom.app` are same-site so `SameSite` is not enough). A non-JSON body returns **400** `bad_request` per the error table 05 §3 (fix the code, not 415). Done in #55.

## Handle and per-IP limits (approved by the project owner 20/10/2026)

- **`handle`** 3–30 characters `^[a-z0-9_]{3,30}$`: the spec contradicted itself (01 F-SOC-01 says 3–20, 06 says 3–30); choose 30 because auto-generated handles need room for an anti-duplicate suffix and the DB already constrains 3–30. Fix 01. Zod currently allowing dots is a code bug (#51).
- **Magic link per IP**: the first version of 05 said "20/hour/IP". Changed to **at most 50 different emails per hour from one IP**: the users are classes and clubs sharing Wi-Fi (same IP), 20 requests/hour blocks a whole workshop; the IP limit is only to stop bots spraying mail to many addresses, while spamming one mailbox already has a per-email limit.
- **Rate limit counting** with Redis as in 05 §6 (port `RateLimiter`); the memory adapter only for local and test.
- **User IP**: taken according to the proxy config; through Cloudflare, read `CF-Connecting-IP` only when the request really goes through Cloudflare. Check on staging before turning limits on.
- **Turnstile** per the spec, done when setting up staging (needs real site keys).

## Closing `zone_visits` entries when world restarts (approved by the project owner 21/10/2026)

- Spec 06 already said `left_at` = "last time the connection was seen", but did not say where to store that mark; the code was filling in the time world came back up, so on every deploy or crash, people in a zone were credited the extra time world was down (wrong `meetup_attendance`, Xóm Wrapped).
- Chose **a `last_seen_at` column on each `zone_visits` entry** (option A), not a shared heartbeat table per world (B): the mark is attached to each entry, easy to understand, `focus_sessions` can reuse the same approach; the error is at most one period for each person.
- World updates `last_seen_at` of open entries in batches, **at most once every 30 seconds**; on restart, `left_at = last_seen_at` (not less than `entered_at`).
- Fix 06 (columns of `zone_visits`, the sentence about world restarting).

## Rounding the Xu share going into the xóm fund (approved by the project owner 21/10/2026)

- The spec contradicted itself: 02 §3.4 says `fundShare(x) = ⌊(20x + 50)/100⌋` (20%, round half up), 06 §4 says `grantReward` "20% (round down, proposed)". The code had two versions of `splitReward` doing it two ways, the one actually adding money (`db/queries`) rounded down.
- Chose **round half up per 02 §3.4**: 02 is the original rule table of the economy (formula and examples), `core/src/rules` is where rules are defined (decision S9); the real ratio going into the fund is closer to 20%. A reward of 1–2 Xu goes entirely to the recipient's wallet.
- Fix 06 §4 to point to `fundShare` of 02. Only the core copy of `splitReward` remains (decision "Code structure and naming").

## Currency unit name in code: `coin` (approved by the project owner 21/10/2026)

- The glossary contradicted itself: §1 "Code (TS, Go, Python…) | English", but the money entry said `Xu` (`currency: 'xu'`) and forbade "coin". This was the only entity with a Vietnamese name in code; the project owner does not want to mix Vietnamese and English in entity names.
- In code renamed to **`coin`**: `currency: 'coin'`, amounts are `coins` (`reward_coins`, `rewardCoins`, `userCoins`, `fundCoins`, metric `coins`), colour tokens `coin` / `coin-soft` / `coin-text`. The UI still shows **"Xu"**, just as `Space` shows "Xóm". The ban becomes: do not use `xu` in code, do not show "coin"/"point" in the UI.
- Two borderline cases are kept as they are: `xom` (product name: `@xom/*`, cookie `xom_rt`, DB functions `xom_*`) and item code `top_ao_dai` (the proper name of the garment, called "ao dai" in English too).
- Fix 00, 02, 06, 10 in the same PR as the code (per the glossary's rule).

## Staging and production deploy branches (approved by the project owner 22/10/2026)

- First version (PRD v1, `docs/stack/railway.html`, `docs/index.html`): staging deploys automatically from branch `develop`, production from `main`.
- Chosen: **staging deploys automatically from `main`**, with **Wait for CI** on (if CI fails Railway skips that deploy); migrations run via the pre-deploy command, not relying on Wait for CI. **Production deploys by tag `v*`**: GitHub Actions catches the tag push event then runs `railway up` into the production environment; production turns off automatic branch deploys. The production part is done when there is production.
- Reason: the repo only has `main`, every PR is squash merged into `main` and rebased on `origin/main` (AGENTS.md); adding `develop` adds a merge step and requires retargeting open PRs, while with no production yet a second branch brings nothing. Railway does not deploy automatically by tag (only by branch), so tags need a GitHub Actions workflow.
- A version tag is not deleted or moved once pushed; on a bug add a new tag. When there is production, turn on a ruleset blocking deletion/overwrite of `v*` tags.

## Review of teammates' PRs, 22/10/2026 (approved by the project owner 22/10/2026)

Decisions drawn from reviewing 8 PRs by BienKieu1411 (#15, #16, #19, #20, #59, #61, #62, #63) against `main` after #82.

- **Idempotency-Key stored in Postgres.** First version (05 §5): "table/Redis `idem:{userId}:{key}` … (proposed)". Chosen: table `idempotency_keys` (06 §2), PK `(user_id, key)`, INSERT a placeholder **before** running the operation, the result written in the same transaction; the key is tied to `operationId` (same key, different endpoint: 409). Reason: #63 stored it in memory and checked before writing, so two parallel requests with the same key still created two xóms, it was lost on restart and not shared between processes; no Redis yet. The shared mechanism reads the contract's `idempotent` flag, not written separately in each controller.
- **Rate limit through port `RateLimiter`**, kept as in section "Handle and per-IP limits": memory adapter for local/test, Redis for staging/production. Reads the contract's `rateLimit` flag.
- **Rate limit headers per draft-ietf-httpapi-ratelimit-headers version -11**: `RateLimit-Policy` + `RateLimit` (05 §6). First version: `RateLimit-Limit`/`-Remaining`/`-Reset` (proposed), without stating the unit of `-Reset`. Reason: those three headers have been dropped from the current draft; the new form can report several rules at once (per IP, per user, per endpoint), matching 05 §6. Cost: the client must read Structured Fields, and the draft may still change (pin version -11).
- **`ListFollowingResponse` has `handle`** (nullable: present when `targetKind = user`, `null` when it is a space). The first version lacked this field so the UI could not build the `/u/:handle` link in the "following" list.
- **The request-to-enter shortcuts Alt + Y / Alt + N are matched by `event.code`** with `preventDefault()` (10 §7.1). The first version said "do not clash with typing keys", but on macOS Option + letter does type characters ("¥", dead keys) so `event.key` cannot be used. Cost: because it goes by key position, on a QWERTZ keyboard the key printed Z must be pressed.
- **Invite defaults: 100 uses, 7-day expiry** (02, permission table). Before that `rules/limits.ts` had `INVITE.maxUses = 100` (proposed) but the contract defaulted to unlimited and the spec gave no number. Reason: a leaked link cannot be used forever; the creator can still choose another number (at most 1000) or unlimited.
- **Fake file store routes `/dev/objects/*` (#13, #16)**: declared in the contract at level `public` (still checking the URL's HMAC signature and expiry), `requireJsonBody` skips exactly this prefix, the route is registered only when `APP_ENV` is `dev`/`test` (with a test that production has no route). Do not loosen `AuthGuard` with a hidden exception.
- **Order**: move the optimistic helper to TanStack Query (as in section "Order of building the web stack") **before** merging #19, #20, #59; #20 uses the cursor helper of #65 (A9), does not sign cursors itself.
- **The teammates' `.agenthub/` tool directory**: add to `.gitignore` and `biome.json` (Biome does not read `.gitignore`) in a separate `chore` PR, like `.claude/`.
- **Name of the optimistic save helper: `useOptimisticPatch`** (10 §6.4, #86). The first version mentioned the name `useOptimisticResource` of the old hand-written queue; the new helper is built on TanStack Query's `useQuery` + `useMutation` per §6.3 rule 1, so it is renamed. Name change only, no behaviour change.
- **Profile photos accept JPEG as a fallback** (06 §6, #16). First version: key `users/{userId}/photo/{uuidv7}.webp`, WebP only. Chosen: the browser exports WebP; if it cannot (canvas returns another type, for example old Safari) it exports JPEG, key ending `.jpg`. `PhotoUploadRequest.contentType` accepts only `image/webp` or `image/jpeg` (the photo is always cropped and converted on the machine before upload). api checks that the key ending matches the object's `Content-Type`. Reason: not every browser can encode WebP from canvas; blocking outright means those users cannot set a photo. Cost: two formats in the store, JPEG is heavier than WebP at the same quality.
- **Theme applied before painting with cookie `xom_theme`** (10 §8, #59). First version: "saved on the server, apply `data-theme` on `<html>` before painting so there is no flash", without saying how; with `localStorage` dropped nothing is left that runs before the first paint. Chosen (the project owner chose option A, 22/10/2026): the web sets cookie `xom_theme` (`system`/`light`/`dark`, not `HttpOnly`, `Secure; SameSite=Lax; Path=/; Max-Age=31536000`, i.e. 1 year) when saving settings; `layout.tsx` reads the cookie on the server side and writes `data-theme` into the first HTML; the cookie is deleted on sign-out; values outside the enum are ignored. The server remains the source of truth, the cookie is only a copy for early painting. After every sign-in and settings load, the web applies theme, motion and rewrites the cookie for the current account app-wide (not only in `/settings`), so switching accounts on the same machine still gives the right theme. 1-year expiry (project owner chose 22/10/2026, replacing a session cookie) so a familiar machine paints correctly from the start; in exchange, on a shared machine without signing out, the sign-in page may flash the previous person's theme; on a new machine with no cookie yet, the theme applies after settings load. Reason: no light flash when the user chose Dark, no extra `localStorage` key.
- **`rateLimit` in the contract is structured data** (05 §6, #63). First version: a free description string (`"5/phút/IP"`, `"1/ngày/space/user (đề xuất)"`), the guard had to split it by regex and fell back to 120/minute when it did not match (open by default). Chosen (project owner chose, 22/10/2026): `rateLimit: [{ limit, window, scope }]`, `window` is `minute`/`hour`/`day`, `scope` is `user`/`ip`/`email`/`token`/`user_in_space`; an endpoint can have several rules (all applied). Other description (minimum spacing, "not built yet" notes) moves to `notes`. Reason: machine readable, no string guessing, adding an endpoint cannot accidentally escape limits.

## World, realtime, media

- The server decides positions; the client predicts its own avatar, interpolates others ~100 ms behind. `avatar:move` at most 20 times/second.
- **Overview view**: everyone receives the positions of the whole space. Phase 1: one topic per space, one aggregated message per tick (up to ~100–150 people/space). Phase 2 (> 150–200 people): world assembles a separate message for each connection, 15 Hz inside the view frame, outside it 5 Hz rounded to 1/4 tile; the client sends `camera:view`. **Drop splitting topics by 16×16 cells** (QĐ-4 of PRD v1).
- Zoom levels: near (≥ 24 px/tile, full detail, names), mid (16–24 px/tile, names only for friends/group, video shrinks into dots), overview (< 16 px/tile, small figures coloured by status, a zone in a meeting shows "🎥 4"). Audio always follows avatar position, not the camera.
- Proximity: on when < 3 tiles, off when > 3.6 tiles; at most 12 incoming video streams at once.
- Media rooms: `space-{spaceId}` for proximity, `zone-{zoneId}` for each zone; the token is signed by the API after checking permission, expires in 1 hour.
- Video: VP8 + simulcast 180/360/720 by default; screen share 1080p15 `contentHint: "detail"` (Text mode) or Video mode; Opus speech + DTX + RED; `adaptiveStream` + `dynacast`. User settings: send Auto/Saver/Standard/High; receive Auto/Data saver/Audio only.
- Image processing on the user's machine; effects turn off automatically if FPS < 24.

## Rooms: naming, locking, asking to enter (direction decided)

- Each zone has a **name set by the space** (default taken from the template, for example "Phòng họp A" (meeting room)); Owner/Admin rename and configure it (privacy, mode). **Room names do not change with events** or anything else.
- **Room lock**: during a meeting, a person in an `open` zone presses lock. An outsider walking to the door is blocked (world treats the zone boundary as a wall) and sees the **Xin vào** (Ask to enter) button. People in the room get the notice "An muốn vào" (An wants to enter), anyone in the room accepts or declines; if nobody answers within 60 seconds it counts as declined (proposed). Once accepted, the requester can walk in.
- The lock opens by itself when the last person leaves the zone. On the map a locked zone shows a padlock icon (visible even at overview).
- Proposed: Owner/Admin can walk straight in (administrative right), with a notice to people in the room; invitees of an event ongoing in that zone also walk straight in.
- Different from a `private` zone (a long-term setting, by the `zone_access` list): the lock is a temporary state, decided by the people inside.

## User settings (direction decided)

Three tiers, stored in three places:

| Tier | Stored in | Examples |
|---|---|---|
| **Account settings** (`UserSettings`) | Server (Postgres), follows the account to every machine | light/dark/system appearance, language, time zone; notifications by kind × channel (in-app, push, email); privacy (who can DM, who sees me online, whether to show "focusing"); focus (default rhythm, answering check-ins via push notification, opening the mic automatically at break); display (show chat bubbles, names on the map at mid level); reduced motion |
| **Settings in one xóm** (`MemberSettings`) | Server, attached to `space_members` | mute this xóm's notifications, mute space chat notifications, pin the xóm to the top |
| **Device settings** (`DeviceSettings`) | Browser (localStorage), not sent to the server | selected camera/mic/speaker, mirrored self-view, background blur (depends on machine power), send/receive video quality, volume, last zoom level and panel layout |

Rule: whatever depends on the hardware or network of the machine in use is a device setting; the rest follows the account. Account settings have default values, only what the user changed is stored; the schema has a `version` so adding fields does not break old data.

**`UserSettings` keys (project owner decided 20/10/2026).** Keep the key set per contract `packages/protocol/src/rest/users.ts`, currently written in `02-domain.md` §6.1, replacing the key set of the first spec version (`646cfd5`). This key set was set by the code first and the spec was then edited to follow (commit `751c1dc`); the project owner reviewed each key again and kept it. Differences from the first version:
- Grouped into `privacy.*`, `focus.*`, `display.*`; renamed `language` → `locale`, `answerCheckViaPush` → `focus.checkViaPush`, `autoUnmuteOnBreak` → `focus.unmuteOnBreak`, `notify` → `notifications`.
- `reducedMotion`: `system` · `on` · `off`, default `system` (follows the machine's `prefers-reduced-motion`), replacing a bool.
- Privacy does not use a "friends" level: `privacy.dmFrom` has `following` (people I follow); `privacy.presenceVisibleTo` is `everyone` · `shared_spaces` · `nobody`, **default `shared_spaces`** (people in the same xóm see me online).
- `display.showNamesAtMidZoom` is a bool (default `true`).
- `privacy.appearInRecaps` and `focus.autoJoinZoneRhythm` are added when building recaps and shared rhythms (table "Not yet in the contract" at 02 §6.1).
- Also has `version`, `revision` (against overwrites, 409) and `updatedAt`.

**Authentication per the first spec version (project owner decided 20/10/2026).** Remove the change in commit `42d4811` (cookie `xom_rt` with `Path=/` being the session for every endpoint, HMAC AccessToken): that change was made by the code diverging and then editing the spec to match, it was not approved. Keep exactly `05-api.md` §2: AccessToken is a 15-minute EdDSA JWT sent with `Authorization: Bearer`, JWKS at `/.well-known/jwks.json`, cookie `xom_rt` is only the RefreshToken with `Path=/v1/auth`, rotated on every refresh. Code fix: #55.

**Grace period on RefreshToken rotation (approved by the project owner 20/10/2026).** First version: "reusing a rotated token → revoke the whole chain", with no exception. Because the web keeps the AccessToken in memory and refreshes on every page load, several tabs loading at once (browser session restore, opening many tabs) or a lost refresh response will resend the just-rotated token, and the user is signed out everywhere although nothing was stolen (reproduced at the services level, #52). Decision:
- Server: within **30 seconds** after `rotated_at` (configurable), reusing that token **returns exactly the next token already issued** (no new token issued, the chain does not branch). Only after 30 seconds is it treated as theft and the whole chain revoked as in the first version.
- Web: tabs share one refresh using the Web Locks API (`navigator.locks`), so collisions are rare.
- Accepted risk: an attacker holding the old token and using it within exactly 30 seconds around the real person's refresh is not detected.
Done together with #55 (tracked in #52).

**How to recover the next token during the grace period (approved by the project owner 22/10/2026).** The DB only stores the SHA-256 hash of the RefreshToken, so the next token cannot be rebuilt in raw form to return to a tab resending the old token. Chosen: the next token is **not random but derived** `next = HMAC-SHA256(REFRESH_TOKEN_SECRET, old token)`; when the old token is reused within 30 seconds, the server recomputes `next`, compares the hash with the next row in the DB and returns it. No new column, the DB never holds a raw token. Not chosen: storing the next token encrypted for 30 seconds (extra column, migration, cleanup and the DB temporarily holding a token); issuing a new token in the same chain (contrary to the decision "the chain does not branch"). Cost: an extra secret environment variable `REFRESH_TOKEN_SECRET`; only someone holding both the old token and this key can compute the next token. The first token of a chain (at sign-in) is still random.

**Cookie `xom_rt` is always `Secure`, even when running locally (confirmed by the project owner 22/10/2026).** Keep exactly 05 §2, no exception for `APP_ENV=dev|test`; Chrome and Firefox treat `http://localhost` as a secure context so they still accept the cookie. If a browser does not accept it, propose again.

**Spec additions of 18–19/10/2026 approved (project owner, 20/10/2026):** renaming gateway → world, game → world-view and the reason Mailer uses an HTTPS API (`2162278`); tables `login_tokens`, `connection_tokens` and the column exception for world (`8b37d91`, except the removed sentence "is also the session"); the magic link verification page must be clicked before sending the token, and the account toast (`9e1e167`); `/auth/email/verify` returns `redirectPath` (`d8fb5cf`); optimistic saving rules (`4dcc7af`); per-endpoint API versions (`92f4313`); two magic links spaced 60 seconds apart (`b10f579`).

## Chat (decided)

- **3 channels: DM, zone, space. Drop "people nearby" chat.**
- Zone channel: recipients are the people standing in the zone according to the position held by the server; the client **does not send zoneId**. On entering a zone you see the history of the 50 latest messages within 24 hours. Private zone: only people with permission to enter can read the history.
- Zone and space messages show a bubble above the avatar for 4 seconds; hidden at overview.
- Files sent in chat are saved into the document cabinet, folder "Từ chat" (From chat).

## Documents (decided)

- The space's **document cabinet** (cabinet): a built-in object in the lobby, free, cannot be sold/deleted, Owner/Admin can move it. Every member views and uploads; the uploader deletes their own files; Owner/Admin delete any file. 1 GB/space, 25 MB/file; space level 3 and up: 3 GB (proposed).
- The zone's **document shelf** (shelf): **gamification**. Bought with the xóm fund for 150 Xu, placed in a zone; whoever can enter the zone can view. Stepping into the zone, the sidebar shows the shelf by itself. Upgrades: level 1 = 20 files; level 2 (300 Xu) = 60 files + pin 3 files on the zone wall; level 3 (600 Xu) = unlimited + project a PDF on the zone's projector so the whole group views the same page. Shelf sprite has 4 states by fullness (proposed).
- Reward: a file opened by 3 other people within 7 days → the uploader gets +5 Xu, at most 3 times/week. "Thanks" on a file counts like an ordinary thanks.
- Upload: the API issues a presigned PUT to R2 (5 minutes), the client reports done, the API checks the real size then writes the table; download by a short-lived signed GET URL after checking permission. Only accepts PDF, images, docx/pptx/xlsx, txt/md, zip; checks extension + magic bytes. Served from `files.xom.app`, `Content-Disposition: attachment` except PDF and images. File reporting; soft delete 30 days. Virus scanning after beta through port FileScanner.

## Focus, shared rhythm (direction decided)

- The unit is a **focus session** of free length; Pomodoro is just one rhythm (`free`, `25_5`, `50_10`).
- **Does not measure input, does not require the tab to be visible.** A check-in about once every ~60 minutes ("Vẫn đang tập trung chứ?" (Still focusing?)), answered with one key or from a notification; no answer within 10 minutes ends the session at the last answer, without losing the earlier part.
- Reward by the minute: 1 Xu / 5 minutes; tapering after 3 hours/day; with a daily cap (proposed). Stopping midway still keeps what was earned.
- **Zone shared rhythm**: anyone in the zone can start it (25/5 or 50/10); the server keeps the start mark, clients compute themselves; someone entering the zone sees "Phòng đang theo nhịp 50/10, còn 23 phút" (The room is following this rhythm, with the time left) and chooses whether to join; joining midway means joining the running cycle, counted from the time of joining. Break time: the mic opens by itself for people who joined the rhythm (if they turned the option on).

## Earning Xu (new table, proposed)

| Source | Xu | Limit |
|---|---|---|
| Focus session | 1 / 5 minutes | tapering after 3 hours/day, daily cap |
| Gathering (≥ 3 people in the same zone ≥ 30 minutes, doing anything) | +15 each | 3 times/day |
| Being thanked | 3 | receive 10, give 5 per day; the two people were in the same zone within the last 5 minutes |
| Contributing to a whiteboard/note during a gathering | 5 | 1 time/gathering |
| A shared file opened by 3 other people | 5 | 3 times/week |
| Hosting an event with ≥ 5 people present | 30 | 2 times/week |
| Arriving at an event on time | 5 | |
| Keeping a streak | +5 → +20 | grows with length; condition: ≥ 25 minutes of focus or a gathering in the day |
| Weekly quest / construction project | 50–300 | per quest |

- 20% of every receipt goes into the xóm fund automatically; for the rest members decide whether to contribute more. XP comes along, cannot be spent. Personal Xu cannot be transferred to others. Xu cannot be bought with money.
- Every reward is computed by the server (worker reads EventBus). Anti-cheating: daily cap, tapering, idempotencyKey, Turnstile at sign-up, accounts < 3 days old have a lower cap, the fund can only be spent on the space's items, items > 500 Xu need a vote of more than half the members, the "Sổ quỹ" (Fund ledger) is public to members.

## Other gamification

- Shop (proposed prices): potted plant/rug/painting/lamp 30–80 (P0); lofi radio 120 (P1, synchronised background music, louder when standing close); fame board 250 (P1, **no ranking by study hours**, changed to "who is thanked a lot, who hosts events"); projector 300 (P1, screen share track becomes a texture on the wall); document shelf 150 (P0); mascot (cat) 400 (P2); video camera 600 + 50/hour (P2, Egress → R2, REC light, records only when everyone agrees; cheap option: whiteboard timelapse); new area 1,000–2,000 (P0).
- Space level by total Xu ever contributed: 1 (0: 12 item placement slots, 1 whiteboard), 2 (1,500: 24 slots, wall/floor recolour, own emotes), 3 (5,000: 40 slots, 2nd new area, vanity link `xom.app/<slug>`), 4 (12,000: "Xóm nổi bật" (Featured xóm), 100-person stage).
- Area: the map has every area pre-drawn; a locked area is covered by a "construction site" + progress bar; world has a blocking wall at the locked area's door; unlock → `area:unlocked`, fireworks for the whole space.
- Construction project (Build): opens an area with Xu + a mix of contributions (for example focus hours, number of shared notes, number of gatherings ≥ 4 people).
- Keep: streak + rest passes (1/week) (pair streak and pair quests dropped 23/10/2026, see the last section), garden (a tree for each focus session ≥ 25 minutes; **no** withering when leaving the tab, withers only when stopping early yourself or not answering a check-in), space stars (utility + scenery), guestbook, mascot, recap + share card, Xóm Wrapped.
- **Drop**: exam season Boss, study Train, Pixel wall, nearby-people chat, Pomodoro as the unit of counting.
- Principles: cooperation before competition (no system-wide personal leaderboard); core features are always free, Xu only unlocks utility/experience/decoration; no real money; privacy (camera focus measurement is only an opt-in option, stores only the number of seconds); missing a day is not punished heavily.

## Calendar (new, direction decided)

- Each space has a built-in **calendar board** (SpaceItem `calendar`) hanging in the lobby, free.
- Event (Meetup): name, start/end time, repetition (RRULE), kind (meeting/work/fun/other), hosting zone, description; option to reserve the zone (the zone shows "Đang có lịch: …" (Scheduled now: …); for a private event only invitees get in).
- Reply Attending/Maybe/No; reminder 10 minutes before with an "Đi tới" (Go to) button (the avatar walks to the zone by itself); comments under the event.
- While it happens: a sign on the map (visible even at overview); can turn on the shared rhythm automatically, open a note automatically as minutes.
- After: minutes, attached files (linked to the zone's shelf), real attendance list (from zone_visits).
- A private `.ics` link for each user to add to Google/Apple Calendar (one way).
- Reward: host +30 when ≥ 5 people are present (2/week); arriving on time +5.

## Aesthetics (direction decided)

- **World**: viewed from above but **tilted vertically (3/4 style, top-down oblique)** to see the front faces of items and characters. The map is still Tiled's orthogonal grid (not isometric). 32 px tiles are the default in the current docs; the art spec author needs to propose and argue (pixel art or not, tile size, character size).
- **Characters**: **composed layer by layer** (body, skin, eyes, hair, top, bottom, shoes, accessory); clothing bought with Xu is a layer. 4-direction spritesheets.
- **UI**: **modern, refined, referencing https://cap.so/home**. The current docs use warm tones (cream, brick red, green, yellow); that is the tone of the documents, not mandatory for the product.

## Contract cross-check (17/10/2026, decided by the coordinator; can be changed if the project owner wants)

- **Item direction**: `dir` (`up`/`down`/`left`/`right`), not a numeric `rotation`. Matches the 3/4 view and avatar directions.
- **Xóm storage**: a put-away item has `stored = true`, `tx`/`ty` null (DB: `stored_at`). Buying without choosing a placement puts the item into storage. Built-in items (`builtin`) cannot be put away. Migration `0004_item_storage`.
- **Quests and construction projects**: there is no "claim reward" step; the worker grants the reward / opens the area itself when the goals are met. Contributing Xu to a construction project through `POST /v1/quests/:questId/contributions` (`source: self | fund`), api emits `build.contributed`. `QUEST_STATES` drops `claimed`.
- **Thanks** only through realtime `thanks:send` (needs to know the two people were just in the same zone); drop REST `/spaces/:spaceId/thanks`.
- **Who writes the tables**: `space_areas` → worker; `thanks` → world; `reports`, `space_bans`, `push_subscriptions` → api. Column-level exceptions: `notifications.read_at` (api), `space_items.state` (world).
- **Colours**: accent indigo `#3D53D3`; room padlock terracotta `#B04520` (red reserved for busy, errors, REC). The world uses the same tokens as the UI.
- **Space template names**: `team_office`, `club_house`, `class_hall`, `cozy_house`; examples in the documents use `team_office`.

## Days by time zone, dropping pair streaks and pair quests (project owner decided 23/10/2026)

- **First version**: every "day" and "week" of the rules is computed in `Asia/Ho_Chi_Minh`; `UserSettings.timeZone` is only for display. **Changed to**: personal rules (daily Xu cap, per-day count limits, streaks, rest passes, focus minute price table, gathering rewards, `user` quests) use the user's effective time zone; rules of the whole xóm (`space` quests, construction projects, statistics) use `spaces.timezone`. Details: 02 §6.5.
- **User**: changes it themselves, does not follow the device automatically; at most 1 time/day; effective from the next 00:00; a suggestion banner when the device time zone differs from the setting. Reason for not following the device automatically: changing time zones repeatedly to open the daily cap many times; the server cannot verify a time zone reported by the client. Cost: people travelling far must change it themselves (the banner eases this).
- **Xóm**: has `spaces.timezone`, default is the creator's time zone, the owner can change it with the same limit and effectiveness rule (not taken from the owner's time zone at each moment).
- **Gatherings**: reward day, daily cap and "3/day" use the **recipient's** time zone, so every daily cap of a user uses the same day boundary.
- **General reason**: users outside Vietnam time have a "day" that is off, so caps and streaks behave wrongly for their experience. Looked at other products (Duolingo, Anki, Habitica, Focusmate): most use the user's time zone; the sources are user posts/blogs, not official documentation. Cost: a time zone library is required (daylight saving change days are 23/25 hours long), the worker schedules by time zone (refilling rest passes, streak reminders).
- **Drop** pair streaks (`streaks.kind = pair`) and pair quests (`quests.scope = pair`, `kind = pair`). Reason: a pair streak across time zones is hard to define and has no common standard; a UI for choosing pairs, with many pairs, is complex compared with a xóm where everyone interacts together. Replaced by personal quests and whole-xóm quests. Fix the line "Keep: streak + pair streak + ... pair quests" in section Other gamification: only personal streaks + rest passes, personal quests and xóm quests remain.
- **Xóm quest reward**: split among each participant (personal wallets), not into the fund as in the first version. "Participating" = having contributed progress > 0 in the quest's period; no participation, no reward. Needs table `quest_participants` (proposed).

## Entering a xóm and private zones (project owner decided 23/10/2026)

- **Two axes**: `visibility` (`public`/`unlisted`/`private`, who sees the xóm) and `joinPolicy` (`open`/`approval`, how to get in, only with `public`/`unlisted`). The first version F-ADM-03 only said "approve people asking to join the xóm" without attaching it anywhere, while `joinSpace` only had self-joining. Invites let people straight in, usable with all three `visibility` values. Keep the name `unlisted` (a familiar term; UI label "Chỉ ai có link" (Only those with the link)); do not use `protected` because it mixes two things (who sees / how to get in). The request/approval flow needs a separate design (issue).
- **`maxMembers`** of a template = the maximum total number of members of a xóm, default 50 for all four templates (proposed, no measurements yet). The number of people at once on the map is limited separately by world. `previewKey` = a static web image, a temporary image until there is artwork.
- **Defer `private` zones and `zone_access`** (first version: Owner/Admin choose the list of people allowed in, a permission change takes effect ≤ 2 s, a person inside the zone is moved out to the door). Reason: room lock (whoever is in the room closes the door, outsiders ask to enter) and private events with zone reservation already cover most of the need for private meetings; a fixed list costs a table, a management screen and synchronisation with world. In this phase every zone is `open` to every member. Keep table `zone_access`, enum `privacy` and the contract, marked deferred; do not implement `GET/PUT /zones/:zoneId/access` and do not allow setting `private`. If redone: do not move people already in the zone out when permission changes, and people outside the list may press Xin vào (Ask to enter) (a proposal discussed, not yet approved).

## Event bus: keep by age, backoff on redelivery, dead-letter (project owner decided 24/10/2026)

- **First version**: stream `bus:activity` trimmed by count (`MAXLEN ~ 10 000` in the adapter; `06-data.md` says `~ 100000`); a failed event redelivered every 30 seconds, an unlimited number of times.
- **Changed to**:
  - Keep events by **age 7 days** (`XADD … MINID ~`) with a **safety ceiling of 500,000 entries** (approximate, `XTRIM MAXLEN ~` when `XLEN` exceeds it) and a **warning** when hitting the ceiling. Both are options with defaults.
  - Redeliver with **exponential backoff + full jitter**, base 30 seconds, cap 10 minutes: wait a random 0..min(10 minutes, 30 seconds × 2^n), n = number of deliveries already made - 1.
  - At most **5 deliveries** (the first + 4 retries); if the 5th still fails, move to stream **`<stream>:dead`** (`bus:activity:dead`) with the error, delivery count, time, then ack on the main stream. Applies to broken payloads too.
  - The backoff formula is **one shared function** `fullJitterDelay` in `packages/core/src/rules/backoff.ts`; the web (WebSocket reconnect, base 500 ms, cap 30 seconds) and the Redis adapter both call it.
- **Reason**: a worker that is slow or stopped for a while must not silently lose reward events (trimming by count can drop unprocessed events, while by age only drops those older than 7 days; the ceiling is a memory safety net with a warning); a broken event must not be redelivered forever (hogs resources, hides real errors) but must be left where a human looks; the backoff formula has a single source instead of everyone writing their own.
- **Cost**: a larger stream (7 days of events stay); if a consumer dies mid-processing the event is only reclaimed after at most 10 minutes (because the idle threshold of `XAUTOCLAIM` generally equals the backoff cap); events in `:dead` need someone to look and handle them by hand.

## Request/approval flow for joining an `approval` xóm (project owner decided 24/10/2026)

The design proposed in issue #124 (Bảo), approved as follows.

- **Entity**: `JoinRequest` (table `join_requests`, written by the API), status `pending | approved | rejected | cancelled`; each xóm/person pair has only one `pending` request. A request that ends because the requester got in another way (invite, the xóm switched to `open`, self-join) becomes `cancelled` (project owner decided, no further confirmation needed).
- **Separate request endpoint** (first version of #124: folded into `joinSpace`, returning `Member`/201 or `JoinRequest`/202). **Changed to**: `joinSpace` stays as it is, always returns `Member`/201; an `approval` xóm calling `joinSpace` gets 403. The requester uses a new operation `createJoinRequest` (`POST /spaces/:spaceId/join-requests`, name approved by the project owner; Bảo decides details in the contract PR). Reason: no change to the return type of `joinSpace`, no need to extend the contract generator for "one operation, two response types", old clients do not meet an unfamiliar 202. The other operations as proposed: `listJoinRequests`, `getMyJoinRequest`, `resolveJoinRequest`, `cancelJoinRequest`.
- **Resending and limits** (Bảo's proposal, accepted by the project owner for the first version): after rejection wait 24 hours before resending; at most 5 new requests per minute per person; requests **do not expire by themselves**; the rejection reason is not stored. The requester's UI shows the time waited ("đã gửi N ngày trước" (sent N days ago)) and a Cancel button so they decide; no new column needed.
- **Pending requests on changes**: if the requester accepts a valid invite or the xóm switches to `open` and they join themselves, the request ends in the same transaction; on ban, xóm switching to `private` or being deleted it becomes `cancelled`; **no automatic bulk acceptance** when switching to `open` (changing policy is not agreeing to each waiting person).
- **50 member limit** (`Template.maxMembers`): counts every role (owner, admin, member, guest) and applies to every way in (self-join, invite, approval); when full, 409 `quota_exceeded` (approving when full: the request stays `pending`).
- **Follow-up work**: a separate contract PR (Bảo) merged before the code; add the operations to `05-api.md` §8, enum/notifications `join.requested`, `join.resolved` to the glossary and protocol in the same PR.

## Time zone of existing xóms (project owner decided 24/10/2026)

- **Question**: after adding `spaces.timezone` (nullable at first so the contract merges before the producer), xóms created earlier have the value `null`.
- **Decided**: the producer PR fills old xóms with the owner's effective time zone (the owner's `UserSettings.timeZone`); if the owner has no time zone yet, `Asia/Ho_Chi_Minh`. Newly created xóms take the creator's effective time zone as decided in section "Days by time zone…". Turn on the time zone feature only after every xóm has been filled.
- **Reason**: closest to the real owner; does not impose a fixed time zone that is wrong for owners in other countries.

## World receives `member.left` through a separate read group per instance (project owner delegated detail decisions, 24/10/2026)

- **First version** (`04-realtime.md` §13): a consumer group per app (`worker`, `world`).
- **Changed to**: `worker` keeps one shared group (consumers share the work); world uses group `world:<instance name>`, one group per instance, so every instance receives every `member.left` and closes its own connections (removed/banned people are moved out ≤ 2 seconds, spec/01 §4.11).
- **Reason**: within one group each event reaches only one consumer, so a shared `world` group would leave the other world instances unaware. The 30-second member check loop remains the safety net.
- **Cost**: an instance renamed or discarded leaves an orphan group in Redis (no cleanup job yet); each new instance rereads the stream from the start once (filtering by event type, dropping `member.left` older than 60 seconds).

## Scope of the first version (v1): core loop first, depth later (project owner decided 24/10/2026)

- **Original**: finish all 51 P0 before beta (`01-product.md` §7, S0–S4).
- **Changed to**: the first version contains only the 27 P0 of the core loop (walking, seeing each other, chat, calls, whiteboard, documents, focus); the other 24 P0 are done in later versions. The full list is in `01-product.md` §4.15. The project owner chose a narrower option than first proposed: **move the whole economy (ECO-01–06) and P0 gamification (GAM-01–03) to a later version**.
- **Reason**: finishing each area completely makes a working product take long; connecting the core loop early shows the shape and corrects direction early.
- **Unchanged**: the P0/P1/P2 priority of each feature and the acceptance criteria; everything already built that belongs to a later version stays in the code (UI not connected). This is a schedule, not dropping features.
- **Open impact**: contract PR `JoinRequest` (#134), the rest of #113 (#133) and the wallet, fund, shop issues (#106–#108) are paused until a later version; design #124 is still kept.
- **Cost**: v1 has no motivation to come back yet (Xu, fund, construction projects); the S3–S5 roadmap no longer matches the schedule.

## First-version avatar: 6-frame idle, sitting and waving not built yet (project owner decided 02/11/2026)

- **Original** (`13-avatar.md` §2–§3): `idle` 4 frames/direction, bob `[0, 0, 1, 1]`; `sit` 2 frames and `wave` 4 frames both in the sheet.
- **Changed to**: `idle` uses all 6 frames/direction of the LimeZu sheet (columns 0–5 of rows 0–3), bob `[1, 1, 0, 0, 1, 1]` (measured from the top of the head 7,7,6,6,7,7 after changing the body shape); `sit` and `wave` for a later version, rows 8–12 of the sheet are still kept but left empty (`TODO(spec/13 §2)`).
- **Reason**: LimeZu's idle frames already come as 6 frames, using all of them matches the original sheet and the hand edits in Sprite Lab; LimeZu has no waving sprite, sitting is not needed in the core loop yet.
- **Cost**: there is no avatar build/draw code yet apart from the design tools (`design/avatar-*.html`, already following 6 frames), so nothing else needs fixing yet. Idle speed stays 4 frames/s so one loop is longer (1.5 seconds).
- **Undecided**: outline colour (`#3a3a50` in the tool versus `#2a2433` in the spec).

## Avatar: one merged clothing layer, a PNG pre-exported per colour variant (project owner decided 03/11/2026)

- **Original** (`13-avatar.md` §4–§5, §9): separate `top`/`bottom`/`shoes` layers, `eyes` and `hair -back` with their own files, recolouring at run time by palette swap from key colours, one file per style; outline `#2a2433`.
- **Changed to**:
  1. One `outfit` layer merging top + bottom + shoes (one item = one set, 12 styles enabled in `design/outfits.json`). `top`/`bottom`/`shoes` are no longer separate layers in v1.
  2. Eyes are already in the `body` layer (`body-01..03`); there is no `-back` for hair in v1.
  3. Pre-export **one PNG per colour variant** (`assets-private/avatars/<layer>/<style>-<colour>.png`, 96×416; the ×2 version in `avatars-build/`, 192×832), no recolouring at run time. Each item's palette comes from `design/palettes/*.json` (pixel meaning codes).
  4. The `right` rows are left empty, mirrored from the `left` rows at composition (exactly §3 `mirrorRight`). Only LimeZu's idle rows (row 1) and walk rows (row 2) are used.
  5. A uniform outline `#3a3a50` (code `000`), matching §10; `#2a2433` in §4 item 4 is dropped.
- **Reason**: each LimeZu top style has many fixed colour details so 4 key shades are not enough; splitting into 3 layers requires redrawing to fit each pair. Pre-exported PNGs are simpler at run time and guarantee the picture matches the hand tuning.
- **Cost**: more files (224 sheets comprising 3 bodies, 53 outfits and the rest hair, each sheet in two sizes); no more free recolouring, adding a colour is adding a file; buying/changing trousers/shoes layers separately is not available. Every v1 item is priced 0 (the economy moved to a later version). `Look` changed to `{v:1, body, hair|null, outfit, accessory|null}` (each part `{itemKey, variant?}` exactly per §6), skin tone chosen by `body_01..03` (3 existing bodies); `13-avatar.md` §3–§9 and the glossary were rewritten accordingly (03/11/2026). The contract (`LOOK_LAYERS`, `Look`, enum `look_layer`, catalog) changed in the same batch.

## `team_office`: area 2 is the event hall instead of the presentation room (project owner decided 03/11/2026)

- **Original** (`12-world.md` §8.1): `area:studio` "Phòng thuyết trình" (presentation room), `zone:studio` stage · 40.
- **Changed to**: `area:event-hall` "Phòng sự kiện" (event hall), `zone:event-hall` stage · 50, to hold events (workshops, sharing sessions, whole-xóm meetings) at a larger scale than the meeting rooms (10 and 6 people). The price of 2,000 Xu and the space level 3 condition stay.
- **Reason**: the project owner wants an area for events, holding more people than a meeting room; 50 is the maximum of the stage (F-WLD-13) and equals `Template.maxMembers` so the whole xóm fits.
- **Cost**: the key name `studio` changes to `event-hall`; no code or seed uses the old key yet. Noted: F-WLD-13 and `12-world.md` §9 say the stage goes up to 100 people at level 4, while `maxMembers` is 50 (total members of every role); undecided, needs the project owner to revisit.

## `team_office`: area 1 is the relaxation garden instead of the rooftop (project owner decided 03/11/2026)

- **Original** (`12-world.md` §8.1): `area:terrace` "Sân thượng" (rooftop) (fun), `zone:terrace-lounge` talk · 12.
- **Changed to**: `area:garden` "Vườn thư giãn" (relaxation garden), `zone:garden` talk · 12. The price of 1,000 Xu stays.
- **Reason**: the project owner chose the name and the garden idea to differ in function from the existing rooms (meeting, focus, coffee).
- **Cost**: keys `terrace` and `terrace-lounge` change; no code or seed uses the old keys yet. The `friends_house` version (`area:rooftop`) is unchanged.

## Status of the world spec: a draft written before there were assets (project owner decided 04/11/2026)

- **What was decided**: the world specs (`12-world.md`, the world parts of `04-realtime.md`) and the catalog `packages/core/src/catalog/items.ts` (`footprint`, `walkable`, `placement`) were written **when there were no real assets yet**. They are **the best draft at that time, not the truth**. When the real assets and data (the LimeZu set, the items the project owner has placed in `design/`) diverge from them, **rely on what exists**, do not follow the letter of the spec mechanically.
- **How to handle a divergence**: state the point of divergence with evidence from the real assets/data, propose a fix for the project owner to approve, then record it in this file. The old rule still holds: **do not silently edit the spec to match the code** and do not diverge from the spec without reporting; the difference is that the world spec is no longer considered an absolutely correct target.
- **Reason**: following the letter of the spec had led to designing collision by tile `footprint` and `walkable`, while the real items are pieces assembled across several tiles, with wall-hung items and functional items.
- **Cost**: readers must look at this file alongside the spec to know what changed. Every change is recorded here, so there are no hidden changes.

## World collision and interaction areas (project owner decided 04/11/2026)

- **Original**: `12-world.md` §2.1 (all 3 rows of the north wall block), §4.3 (`collides` per tile, `footprint` `"w,h"` per tile), §7 (item footprints), figures table (character collision box 20 × 12 px); `grid.json` carries per-tile blocking bits and item footprints.
- **Changed to**:
  1. **Characters walk through each other**, no person-to-person collision.
  2. **Arbitrary collision shapes**: rectangles or polygons, in **world px (32 px/tile)**, anchored at the **bottom-left** corner of the item. An empty shape list means it can be walked through (rugs, wall-hung items).
  3. **Collision belongs to the item (`SpaceItem`), not to each picture piece.** An item consists of one or more picture pieces (for example a meeting table is 16 pieces) and carries: the list of pieces, `collider[]` (blocks the way), `interact[]` (interaction areas, do not block). Collision shapes do not depend on what class the item is.
  4. **Classification uses existing names**: functional or decoration is the field `function` (`null` = decoration); built into the template or bought is the flag `builtin`. The items the project owner has placed (145 objects) are `SpaceItem`s with `builtin: true` (exactly per the glossary's renaming table: `map_objects` → `space_items` with `builtin: true`). The Tiled layer `decor` is only kept for purely decorative pictures, no collision, no interaction. **Do not use `decor`, `prop`, `asset` to call items.**
  5. **Walls hug the wall foot as drawn**; drop the "always 3 blocking rows" constraint of §2.1. Wall height is only the picture.
  6. **Gap slipping support**: overlapping the edge of a blocking tile by at most 6 px nudges through the door.
  7. **No sitting**: chairs are decorations or accompanying items, there is no sit action, no `SEAT` bit.
  8. **Interaction areas in v1**: only drawn, stored and debug-drawn; behaviour does not run yet.
  9. **The 20 × 12 px character collision box is a temporary constant**, decided after the project owner tries walking with a slider in the prototype; the final number is recorded with its reason.
  10. **Organised by registry**: kind names (`COLLIDER_KINDS`, `INTERACT_KINDS`) are placed in a separate file `packages/protocol/src/world/collision.ts` (**not** added to `enums.ts`); each collision kind is one file in `packages/core/src/sim/collider-kinds/`, registered with one line, checked with `satisfies Record<ColliderKind, …>`. `SpaceSim` only receives a flat list of shapes + flags, does not branch on item names.
  11. **v1 scope**: only the template's built-in items. Shop items (`items.ts`) come later, and will reference the drawn shapes.
- **Reason**: real data shows 145 objects have only 74 distinct pictures, 133 objects are pieces cut from an unnamed sheet, and items assembled from many pieces (two meeting tables: 16 and 15 pieces) so a per-piece tile `footprint` does not describe collision correctly. There are both functional items (whiteboard, blackboard, pin board, bookshelf, computer) and decorations.
- **Cost and undecided points**:
  - New names must go into `00-glossary.md` in the same first PR: `collider`, `interact`, and a name for "items assembled from many pieces" (**not named yet**, awaiting the project owner's approval). Spec `12-world.md` §2.1, §4.3, §7 and the figures table are not fixed yet; fix in a `docs(spec)` PR.
  - `SpaceSim` currently only understands tiles and the 20 × 12 box; supporting arbitrary shapes on the server is a separate PR, heavier than the drawing part.
  - Need to decide how multi-piece items are stored, in the DB or in template data files (`02-domain.md` on the columns of `space_items` not yet read carefully).
  - The Tiled export format has not been compared yet; will be done before finalising the schema.
- **Ruled out**: `prop`/`props`, `asset` (the glossary forbids them for items); `ObjectDef` and `props.ts` (adds a third catalog); using `decor` for functional items (wrong meaning); attaching collision shapes to `items.ts` (fields written before there were assets).

## Item occlusion order (project owner decided 30/11/2026)

- **Original**: no rule yet; the prototype temporarily sorted by the bottom tile of each piece, then added a "standing beside draws the character on top" rule.
- **Changed to**: follow Godot. Each item has `sortY` (sort line, like `y_sort_origin`), by default computed from the lowest visible bottom of the pieces, adjustable by hand. `z` is a coarse layer. Drop the "standing beside" rule.
- **Reason**: a home-made rule easily goes wrong with oddly shaped items; Godot gives the designer the right to place the sort line per item.
- **Cost**: the name `sortY` is not in `00-glossary.md` yet, awaiting the project owner's approval; this line must be drawn by hand for items where the automatic one does not look right.

## Character collision box (project owner decided 30/11/2026)

- **Original**: temporary constant 20 × 12 px (section "Collision and interaction areas", item 9).
- **Changed to**: **28 × 14 px** at the feet.
- **Reason**: the character is 32 px wide so a box of 20 lets the picture intrude about 6 px on each side into items and get cut off sideways; the project owner tried 28 and 32 in the prototype and chose 28 × 14 because standing against items it is not cut off and it can still slip through gaps.
- **Cost**: only 4 px narrower than 32 px so a 1-tile door still has to rely on the 6 px gap slipping rule; need to retry once there are real collision shapes for walls and doors.


## Circles for collision and interaction areas (project owner decided 30/11/2026)

- **Original**: each shape is only `rect` or `poly`; circles in the drawing tool were saved as 24-point polygons.
- **Changed to**: add kind `circle` (`x`, `y` is the centre, `r` is the radius, world px, origin at the item's bottom left) for both `collider` and `interact`.
- **Reason**: a 24-point polygon is hard to edit (24 pairs of numbers), the radius drifts due to rounding; a circle needs only 3 numbers and checks "point in shape" by distance.
- **Cost**: `packages/protocol`, `core` and `world` must handle one more shape kind; for collision, need to check the intersection of a circle with the character's foot box (28 × 14).

## Collision shapes by state, walls by sprite, compact map (project owner decided 30/11/2026)

- **Original**: `collider` is a list of shapes; walls block by tile; `team_office` is 40 tiles tall; an open door uses the same shape as a closed door.
- **Changed to**:
  1. `collider` is a map from state → shapes, always with `default`; a state without shapes uses `default` (no `openable` flag). v1 only has `open`, used for doors.
  2. Each wall tile is an item; tiles with identical images are the same type and share shapes and `sortY`.
  3. A door opens while the character's feet are inside `interact`.
  4. `team_office` shrinks from 60 × 40 to 60 × 35 tiles (drop 5 empty rows, layout kept); still within the spec's range of 50–80 × 35–50.
- **Reason**: an open door must have a passage while the door frame still blocks; outer walls are thinner than walls between two rooms so they cannot share one shape; walking down the map took too long.
- **Cost**: state names must be registered in one place; `SpaceSim` must know how to pick shapes by state; data already placed on the 60 × 40 version must have rows shifted to match the cut map.
- **Names decided (approved by the project owner 30/11/2026)**: `collider`, `interact`, `sortY`, `circle`; the only state is `open` in v1.
- **Undecided**: a name for multi-piece items, where shape data is stored (template file or DB). The interaction area trigger mode was decided 02/12/2026 (section below).

## Interaction area trigger modes (project owner decided 02/12/2026)

- **Decided by**: the project owner, on 02/12/2026: "decided: interact auto and press".
- **Original**: the trigger mode of interaction areas (`auto`/`press`) was not decided.
- **Changed to**: each item has a field `trigger` for its `interact` shapes, two values, default `auto`:
  1. `auto`: takes effect while the character's feet are inside the area (current door behaviour: opens while the feet are inside `interact`, closes once outside).
  2. `press`: takes effect while the character's feet are inside the area **and** the player presses the interact key.
- **Reason**: doors need `auto` right now; `press` is needed for later interactions such as sitting or opening items.
- **Cost**: a new realtime message must be added (spec/04) before `press` can run; until then `SpaceSim` skips `press` doors (they do not open by themselves).

## Source of drawing data for team_office v1: the design/ tool instead of Tiled (project owner decided 02/12/2026)

- **Decided by**: the project owner, on 02/12/2026: "decided: A and 4 PRs".
- **Original**: spec/12 §4.1 and §4.7: maps drawn with Tiled (`map.tmj`), exported to `map.json`, `maps:build` generates `grid.json` for `SpaceSim`.
- **Changed to**: for `team_office` in v1, drawing data is taken from the files already drawn with the tools in `design/` (`world-layout.team_office.compact.json`, `collision.team_office.json`). A script (`bun run maps:build`, in `packages/world-view/scripts`) reads them and generates `render.json` for `world-view`. Data for `SpaceSim` still comes from `packages/core/src/sim/maps/team-office.data.ts` (generated from the same design files, per #141). The other templates have no map yet so are not affected; when drawing them, choose again between Tiled and the design/ tool.
- **Reason**: `team_office` is already drawn in the design/ tool (layout, collision shapes); rebuilding it in Tiled costs effort without adding features for the first version.
- **Cost**: for the time being there are two map data paths (design/ and Tiled in the spec); `maps:build` must read the JSON format of design/; the official storage place for the drawing data is still undecided.
- **`world-view` build plan** (also decided 02/12/2026): 4 PRs in order: (1) package, `assets:build`, replace `map-canvas`: floor, walls, zones, camera; (2) items by `sortY`, shadows, doors by state, collision debug overlay; (3) layered characters, names and chat bubbles; (4) the `over` layer, occlusion areas, preset zoom.

## Movement by tick: inputs tagged with tick numbers, drift-compensated tick scheduling (project owner decided 02/12/2026)

- **Decided by**: the project owner, on 02/12/2026: "Choose C, write the proposal to change spec/04 and then implement". C is the mechanism of tagging inputs with tick numbers, chosen after trying it on a simulation page against keeping as is, a queue of one input per tick, and client-side smoothing only.
- **Original** (spec/04 §3): `avatar:move {seq, dx, dy, dir?}`; the server queues inputs, applies at most 2 inputs each tick then steps once; 300 ms intent expiry (`INTENT_TTL_MS`); the delta carries `seq` for client reconciliation; ping once every 15 seconds; ticks scheduled with a fixed period.
- **Changed to**:
  1. `avatar:move {tick, dx, dy, dir?}`: `tick` is the server tick the input aims at. Remove `seq` from `avatar:move`, from the `avatars:delta` tuple and from `self.lastSeq` of the snapshot; acknowledge with the `tick` of `avatars:delta`. Bump `PROTOCOL_VERSION`.
  2. The server keeps an input buffer by tick; each tick each avatar steps exactly once. Late inputs are dropped and counted into `late`; intent expiry counted in ticks (`INTENT_TTL_TICKS` = 4, ≈ 267 ms, not exceeding the old 300 ms); drop the rule "at most 2 inputs per tick".
  3. The client synchronises its clock with a ping every 1 second (previously 15 seconds; the spec's message table already said 1/second), runs ahead of the server by `lead` ticks (self-adjusting by `late` and `slackMs` in `connection:pong`), reconciles by `tick`.
  4. The server schedules ticks with drift compensation: tick n runs at `start_time + n × TICK_MS`.
- **Reason**: the server merged inputs then stepped once, while the client replayed each input as one step, so the two sides counted different units and diverged when inputs piled up (the character slides back on stopping, overshoots). Tagging inputs with ticks makes both sides count the same unit. `setInterval` delay accumulates so real ticks are slower than 15 Hz.
- **Cost**: breaks the contract (message, delta, snapshot); inputs later than `lead` are dropped (a short press can be lost; the client raises `lead` to reduce this); the client must synchronise its clock and keep the `lead` state; pings 15 times more frequent; a hidden tab slows timers so it must resynchronise on return.
- **Not verified**: all earlier comparison numbers are a simple simulation, not measured on real code. `TICK_HZ` stays 15 (changing to another frequency changes all of §3).

## Avatar walking speed: 5 tiles/s = 160 px/s (project owner decided 02/12/2026)

- **Decided by**: the project owner, on 02/12/2026: "ok, change it to 160".
- **Original** (spec/04 §3): 4 tiles/s = 128 px/s (proposed; diagonals normalised), i.e. 128 / 15 px per tick.
- **Changed to**: 5 tiles/s = 160 px/s (proposed; diagonals normalised), i.e. 160 / 15 px per tick (≈ 10.67 px).
- **Reason**: the project owner chose speed 160 when tuning the character in the design/ tool (`hitbox.speed` in `design/collision-export.team_office.json`) and found 128 too slow. This value had not been copied into the spec when the 28 × 14 foot box was decided (30/11/2026).
- **Cost**: the character walks 25% faster; 10.67 px per tick instead of 8.53 px. Collision is checked per axis so the 28 × 14 foot box still does not pass through thin walls (confirmed by existing tests). Walk animation rhythm (10 frames/s) unchanged.

## Doors animate through intermediate frames (project owner decided 02/12/2026)

- **Decided by**: the project owner, on 02/12/2026: "ok, do it", after the question "why does the door only jump between closed and open without intermediate frames".
- **Original** (spec/12 §4.3a and §7.1): a door has only the two states `default` and `open`, drawn by switching frames instantly, with no animation.
- **Changed to**:
  1. A door animates through the intermediate frames of the source sheet. When the door opens it runs forward from frame 0 to frame `open`; when closing it runs backward from the current frame to frame 0. A state change midway continues from the current frame in the new direction, without jumping to the start or end. Default speed 12 frames per second, a constant in a single place.
  2. The animation is only the drawing. The collision state (`default` / `open`) and the server-side door logic stay: the view still computes door state from character feet with `syncDoors` of `@xom/core`, and collision uses that state immediately, without waiting for the animation.
  3. The drawing data of each door type records the number of frames from frame 0 to frame `open`; `assets:build` bakes all those frames into the item's sheet so no extra files are needed at run time. Items that are not doors keep the column = state convention.
- **Reason**: switching frames instantly looks abrupt while the artwork already has the intermediate frames.
- **Cost**: sheets of door items are larger (one column per frame instead of two columns); the drawing data gains a frame count field; drawing only, no change to collision or server.

## The character consists of three pre-coloured layers, no recolouring at run time (project owner decided 02/12/2026)

- **Decided by**: the project owner, on 02/12/2026, chose option A (three pre-coloured layers) after the coordinator reported that the character set drawn in Sprite Lab does not match spec/13.
- **Original** (spec/13 §4 to §7): eight layers `body`, `skin`, `eyes`, `hair`, `top`, `bottom`, `shoes`, `accessory`; colours changed at run time by palette swap over key colour ramps (8 skin tones, 10 hair colours, 5 iris colours, 10 fabric colours); a `Look` of eight fields; a proposed catalog of 49 items priced 40 to 200 Xu.
- **Changed to**:
  1. Three layers `body`, `outfit`, `hair`, drawn in that order. Each catalog item is a **style** (`body_01`, `outfit_01`, `hair_01` …); `variants` are the variant numbers that really exist on disk (`"01"`, `"02"` …); each variant is a pre-coloured sheet. No palette swap. `body` is three skin tones, with eyes in the same image and no variants; `hair` may be null (bald head); `outfit` is required.
  2. `Look` = `{ body: { itemKey }, outfit: { itemKey, variant }, hair: { itemKey, variant } | null }`, no `v`. Change `LOOK_LAYERS`, enum `look_layer`, the type of `users.look`; `PROTOCOL_VERSION` from 2 to 3.
  3. Files `avatars/<layer>/<layer>-XX-YY.png` (`body/body-XX.png`); the `right` rows are left empty and mirrored from the `left` rows; only rows 0, 1, 3, 4, 5, 7 have pictures, `sit` and `wave` not drawn (TODO at spec/13 §2).
  4. Every item `price: 0`; the project owner sets prices later.
  5. Migration `0014_avatar_look_layers`: every `users.look` not in the new shape becomes `{}` (choose the look again, like a new account); every old `wearable` item is marked `retired_at` and moved to the nearest new layer (`skin`, `eyes` to `body`; `top`, `bottom`, `shoes`, `accessory` to `outfit`) because the new enum lacks the old labels; no row of `items` and `user_items` is deleted.
- **Reason**: figures the coordinator checked on the project owner's character set (`assets-private/avatars/`): there is no key colour ramp (279 different colours, no `#2a2433` outline), only rows 0, 1, 3, 4, 5, 7 have pictures, there are no separate shoe, trouser or accessory sheets. The eight layers and palette swap of the original cannot apply to this set.
- **Cost**: breaks the contract (`PROTOCOL_VERSION` 3, old clients get `protocol_mismatch`); every saved look is reset; 224 sheet files instead of about 30, loaded per variant so more requests when there are many different looks; users only choose among existing variants, no free recolouring; shoes, trousers, accessories are no longer separable; `sit` and `wave` show no picture yet; old items can no longer be worn (the `items` and `user_items` rows are kept, retired).
- **Not verified**: real display of the sheets in the scene and composition cost with many variants; loading the real sheets into `world-view` is done in a later PR.

## Walls and wall-hung items sort by sortY (project owner decided 03/12/2026)

- **Decided by**: the project owner, on 03/12/2026, chose option A after the coordinator pointed out that the old spec §5 conflicts with the decision of 30/11/2026.
- **Original** (spec/12 §4.2, §5): walls at fixed depth 3 ("a character never stands behind the north wall"), wall-hung items at fixed depth 4, not y-sorted.
- **Changed to**: each wall tile is an image at depth `1000 + sortY` of the wall type (same `y` adds `x / 100000`), like items (decision of 30/11/2026 on walls by sprite type and `sortY`). Wall-hung items are drawn at the depth of the wall tile they hang on plus 0.5.
- **Reason**: with walls at depths in the thousands, wall-hung items at depth 4 lie under every wall tile and are hidden (22 items). Option B (keep depth 4 and raise wall tiles) puts wall tiles under a character standing behind the wall, showing the character in the middle of the wall.
- **Cost**: spec §4.2 and §5 change; wall-hung items depend on the wall tile they hang on (`wallSortY` baked into the drawing data).

## Doors open only when the gates allow; the client knows zone entry permission (project owner decided 03/12/2026)

- **Decided by**: the project owner, on 03/12/2026, after the coordinator reported two verified bugs: the event hall door opens while the area is still locked, and the client stutters backwards at the garden door and the event hall door.
- **Original** (spec/12 §4.3a, spec/04 §6, spec/06 row `zone_access`): an `auto` door opens when character feet are inside `interact`, asking nothing else. The client does not receive its own `zone_access` list so it predicts that everyone can enter a `private` zone; the server uses the real list, blocks and pulls back. The `zone_access` row says "deferred, not used" although world already reads this table.
- **Changed to**:
  1. `syncDoors` asks an ordered list of `DoorGate`s before opening a door; if the first gate refuses, the door stays closed. Gates are evaluated for each person standing in `interact`; the door opens when at least one person is allowed. Three built-in gates: area not yet unlocked, zone room-locked against outsiders, the person is not allowed into the zone (the same `decideZoneEntry` as the avatar step). The `onOpen`/`onClose` hooks run when the door state really changes and do not affect the decision. A door does not close while someone's foot box still presses on its closed shape. `press` doors still do not run.
  2. `space:snapshot` gains an optional field `zoneAccess` (the `zoneId`s the recipient may enter) and there is a new message `zone:access_changed { zoneIds, t }` sent only to that person when the list changes. The client uses this list instead of assuming "has permission", and registers the same three gates as the server. Other people are treated by the client as members without private permission (the client does not know their permission). `PROTOCOL_VERSION` stays 3 (spec/04 §14: adding an optional field and a new message does not bump it).
  3. The client handles `area:unlocked` to unlock an area mid-session (previously it only read `areas` of the snapshot).
  4. spec/06: the `zone_access` row changes from "deferred" to "world reads and sends to the client".
- **Reason**: one door-opening rule with a single place to add a new rule (a gate function, registered at the host), shared by server and client so they cannot diverge; the client knows the real permission so no backward stutter.
- **Cost**: `syncDoors` gains a parameter; each tick the server asks a few more gates for each door with someone standing near; one more message and one optional field; the mapping from door to area and zone is inferred from map geometry (the centre of the `interact` area lies in the area's gate, the nearest zone within reach of the area) so new maps must keep doors close to their zones; the door picture in `world-view` (`DoorStates`) still only follows distance, does not use the gates yet.

## Wall tiles beat characters on the same sort line (project owner decided 03/12/2026)

- **Decided by**: the project owner, on 03/12/2026, chose option A (change the tie rule) instead of option B (add collision shapes to the wall cap tiles).
- **Original** (spec/12 §5): wall tile depth is `1000 + sortY`, same `y` adds `x / 100000`, so a character with feet exactly on the sort line and `x` larger than the wall tile is drawn in front of the wall.
- **Changed to**: wall tile depth additionally gets `WALL_TIE_BUMP` = 0.05 (larger than the maximum `x` term of about 0.02, smaller than the layer step 0.1 and the wall-hung item 0.5), so at the same `y` the wall is always above characters and items.
- **Reason**: six wall cap tiles have no collision shape on purpose (a character walks close to the wall from the north, the real collision shape is in the tile below). A character walking down onto cap tile (41,16) is covered by the wall while the feet are at y 513..543 then jumps in front of the wall when the feet stop at y 544 (exactly line 544). The other cap tiles: (0,2), (14,2), (25,2), (43,2), (17,21).
- **Cost**: spec §5 changes one line; every wall tile beats items on the same line (items placed exactly against the wall's line); a character standing exactly on the wall's line has the body part above the feet covered by the wall.

## Doors carry their area and zone constraints in the map data; the door picture follows the gates (project owner decided 03/12/2026)

- **Decided by**: the project owner, on 03/12/2026, after the coordinator re-reviewed the work of 03/12/2026 ("Doors open only when the gates allow").
- **Original** (section "Doors open only when the gates allow", part "Cost"): the mapping from door to area and zone is inferred from map geometry at run time (`bindDoors`: the centre of the `interact` area lies in the area's gate, the nearest zone within reach of the area); the door picture in `world-view` (`DoorStates`) still only opens by distance.
- **Changed to**:
  1. `MapDoor` gains `areaKey: string | null` and `zoneKey: string | null`. The data generator tool (`scripts/gen-team-office-map.ts`, function `deriveDoorBindings` in `scripts/door-binding.ts`) infers them once from the export file with exactly the old rule and writes them into `team-office.data.ts`; it reports an error naming the door when there are two candidate areas or two candidate zones, or when a gate is within reach without containing the centre. Runtime code only reads these two fields; `bindDoors` is deleted. The zone field is named `zoneKey` (the zone's `mapKey`), not `zoneId`: at data generation time there is no zone id yet (the client uses the template id, world replaces it with the id in table `zones`), so writing an id into the data would diverge between client and server. The zone gate converts `zoneKey` into the id of the running map.
  2. `DoorStates` in `world-view` no longer has its own door-opening rule: it reads `WorldViewSource.doorOpen(doorKey)`, and the web client answers with the door state of the client's own map (which has run `syncDoors` with the three gates for the predictor). The `onOpen`/`onClose` hooks are set at `WorldModel.doorHooks`.
  3. World also subscribes to BusEvent `zone.configured` (read group `world:<instance name>`); when `accessChanged` is `true` it reloads the `zone_access` of people connected in that space and calls `SpaceSim.setZoneAccess`, so `zone:access_changed` is really sent.
  4. The client converts the room id of its own avatar from the id in the snapshot (database id) to the id on the map (matched by `mapKey`) before handing it to the predictor, so a person standing in a locked room is not blocked while walking inside it.
- **Reason**: one source of truth for "which area and zone does this door belong to" lives in the data, checkable at data generation instead of failing silently at run time; the door picture and the simulation cannot diverge; zone entry permission changing mid-session reaches the client.
- **Cost**: the generated data gains a `doors` list and must be regenerated when the design files change; doors of new maps must have constraints (if missing, `buildTeamOfficeMap` reports an error); the drawn door state changes with the predictor's 15 times per second tick instead of every frame; only the entry permission part of the new `zone.configured` is handled (name, `privacy`, `mode` are not yet applied by world on receiving this event). Not done: declaring door constraints by hand in the `design/` tool (if the project owner wants it, that is a separate decision); api does not emit `zone.configured` yet because `PUT /zones/:zoneId/access` is still deferred.

## Character foot box 26 × 14 (project owner decided 03/12/2026)

- **Decided by**: the project owner, on 03/12/2026, after redrawing collisions in the design tool (the export says `hitbox.w` = 26).
- **Original**: 28 × 14 px at the feet (decision of 30/11/2026).
- **Changed to**: **26 × 14 px** at the feet; `HITBOX_W` = 26, height stays 14.
- **Reason**: the project owner set 26 when tuning item collisions.
- **Cost**: every test and document mentioning 28 must follow 26; positions computed with the 28 box may differ by a few px.

## English for the spec and all code-side text (project owner decided 02/12/2026 and 03/12/2026)

- **Decided by**: the project owner. 02/12/2026: all code-side text is English; only `docs/` files and end-user UI strings stay Vietnamese. 03/12/2026: "the spec is written in English".
- **Original** (`AGENTS.md`, section "Language"): the spec, documents (`spec/`, `docs/`, markdown files) and UI text are written in Vietnamese; the design HTML files in `design/` too; everything else in English.
- **Changed to**: `spec/` is written in English. The language rule in `AGENTS.md` (itself translated to English) now reads: English everywhere (code, comments if any are allowed, READMEs and all markdown, `spec/`, config descriptions, test names, commit messages); Vietnamese only for `docs/`, end-user UI strings (including UI copy quoted in `spec/`) and the HTML design files in `design/`. The existing spec files were translated without any design change; owner quotes recorded above are translations of what was said in Vietnamese.
- **Reason**: all code-side text is English.
- **Cost**: teammates have to read English; open PRs that touch `spec/` will conflict with the translation.

## `apps/world/src/space-runtime.ts` renamed to `space-registry.ts` (03/12/2026, PR #175)

- `AGENTS.md` bans the word "runtime" in file names, so `apps/world/src/space-runtime.ts`, named in section "Code structure and naming", is now `apps/world/src/space-registry.ts`.

## Knock admit time 60 s and camera key C (project owner decided 03/12/2026)

- **Decided by**: the project owner, on 03/12/2026.
- **Original**: `01-product.md` F-WLD-08 said 2 minutes to step in after being accepted (`04-realtime.md` §8 says 60 seconds, as already chosen in D11); F-MED-03 said keys M, V (`10-ui.md` §7.1 says M, C).
- **Changed to**: 60 seconds; M toggles the mic, C toggles the camera.
- **Reason**: remove contradictions between spec files.
- **Cost**: none in code: `KNOCK_ADMIT_TTL_MS` is already 60 s and media shortcuts are not built yet.

## Spec contradictions resolved (project owner decided 03/12/2026)

- **Decided by**: the project owner, on 03/12/2026, accepting the coordinator's proposals.
- **Account deletion**: original 14 days (`01`, `02`), 7 days (`06`), "soft delete 30 days" (`05`). Now 14 days, signing in again cancels. The 30 days stay for deleted files.
- **Access lost while inside a zone**: original `02` §2.2 moved the avatar out within 2 s, `04` §8 left people inside when a zone turned private. Now nobody is moved out; they cannot come back without permission. Cost: someone without permission keeps hearing the zone until they leave. The sim no longer evicts on access or role changes.
- **Stopping a shared rhythm**: `02` §2.1 applies (starter, Owner/Admin, or anyone in the zone once the starter has left), not "anyone in the zone".
- **Reserving a zone for a meetup**: `02` §2.1 applies (a member with permission to enter the zone), not Owner/Admin only.
- **Radio and projector state**: `space_items.state` in Postgres, not Redis, so it survives a restart.
- **`06` header**: "fix to match the code" removed; the spec stays the source of truth.
- **Stale text**: F-GAM-05 in the sprint plan, area names in `12` §8.1, look layer count in `12` §10, and the `cozy_house` whiteboard placed in a "reading corner" that the template does not have (now the living room).

## `docs/` leaves git; CI rejects new code comments (project owner decided 03/12/2026)

- **Decided by**: the project owner, on 03/12/2026.
- **Original**: `docs/` was tracked, with `docs/code/symbols.html` regenerated from JSDoc and committed.
- **Changed to**: `docs/` is in `.gitignore`. `bun run code-map` takes file descriptions from folder READMEs. `scripts/comment-rule.test.ts` fails on a comment in any file outside `scripts/comment-baseline.txt`.
- **Reason**: no comments in code, so the knowledge lives in READMEs; the generated and study pages do not need review in pull requests.
- **Cost**: a fresh clone has no `docs/` (spec links into it only resolve on a machine that has the folder); open pull requests that add comments to files outside the baseline will fail CI after rebasing.

## Area gate covers the whole opening in the wall line (project owner decided 03/12/2026)

- **Decided by**: the project owner, on 03/12/2026, after seeing a walkable tile left beside the blocked gate of the event hall and asking that the rule hold for every door, not one case.
- **Original**: the `gate` rect of the layout file was used as is (the door tiles).
- **Changed to**: `scripts/gen-team-office-map.ts` extends each gate along the wall line (`scripts/gate-opening.ts`) over every adjacent tile where a foot box can still stand at one of three probe heights; it stops at the first tile that is blocked at all three, and fails when the gate would grow by more than two tiles. The layout file and the design tool are unchanged.
- **Reason**: a locked area must be blocked across the whole opening, and the rule must come from data, not from per-door edits.
- **Cost**: garden and event hall gates are one tile longer than the door (3 tiles instead of 2); an owner edit of the wall colliders changes the derived gate at the next generation.

## The character has no `sit` and no `wave` animation (project owner decided 07/12/2026)

- **Decided by**: the project owner, on 07/12/2026: these two animations are not wanted (they had said so before; the spec still listed them as P1 with a TODO).
- **Original** (spec/13 §2, §3): `sit` (4 directions, 2 frames, 2 frames/s, on a seat tile) and `wave` (down only, 4 frames, 8 frames/s, with the emote 👋), rows 8 to 12 of the sheet, waiting for art.
- **Changed to**: only `idle` and `walk` exist. The sheet keeps its 13 rows (192 x 832 after the build) because the art files on disk have that size; rows 8 to 12 are reserved and unused. Emotes remain icons above the head. `ANIMATIONS` and `ANIMATION_REFS` (8 refs) lose `sit` and `wave`.
- **Reason**: the owner never wanted to draw them; a TODO that no one will do hides the real state of the spec.
- **Cost**: an avatar never changes pose on a seat; the item `seat` property has no avatar effect until a new decision.

## The server removes people from media rooms (project owner decided 07/12/2026)

- **Decided by**: the project owner, 07/12/2026.
- **Original**: a 1-hour MediaToken, and on leaving a zone only the `media:revoked` message to the client.
- **Changed to**: the MediaToken lives 10 minutes; the world also removes the participant from the LiveKit room, revoking earlier tokens, on leaving a zone (`zone-{zoneId}`) and on losing membership (`space-{spaceId}` and the zone room the person was in).
- **Reason**: a modified client could ignore the message and keep listening; LiveKit revocation lasts 10 minutes.
- **Cost**: the token is renewed about every 5 minutes; an extra server API call.

## Flat controls, shadows only on floating layers (project owner decided 07/12/2026)

- Original choice (`10-ui.md` §1, §4.3, §6.1): the soft accent button has a pale gradient, an inner border and an inner highlight; outline buttons use shadow `button`; the selected segment uses shadow `xs`.
- Decision: controls are flat (fill and border only). Shadows stay on floating layers: HUD, menu, popover, dialog, toast.
- Reason: the keycap look breaks the flat style the owner wants for the app.
- To follow in the implementation PR: remove tokens `shadow-button` and `shadow-button-accent` and update `packages/ui`.

## Desktop dock uses 36 buttons (project owner decided 07/12/2026)

- Original choice (`10-ui.md` §6.2): the media control bar is 56 high with round 44 buttons everywhere.
- Decision: on desktop the bar is 48 high with round 36 buttons, the default control height. Phones keep 56 and 44.
- Reason: 44 looks oversized next to the other controls; it is only needed for touch. A smaller dock also covers less of the map.

## One scrollbar style for the whole app (project owner decided 07/12/2026)

- Original choice: the spec did not define scrollbars, so the browser default applied.
- Decision: a thin round thumb (4 px in a 12 px transparent track, `border-strong`) everywhere; scroll areas reach the container edge so the bar never touches the content.
- Reason: the default bar sitting against the content looks poor.
- Amended 12/12/2026 (project owner: the scrollbar rule is for the whole app): the track is inset from the top and bottom of the container by the container's corner radius (`--xom-radius-md`), so the bar never runs past a rounded corner. Original: the bar ran the full height. Reason: on the whiteboard panels and menus the thumb stuck out of the rounded card.

## Device check has one way in (project owner decided 07/12/2026)

- Original choice (`11-screens.md` S9): a second link "Vào mà không bật camera" and a checkbox "Lần sau vào thẳng" under "Vào xóm".
- Decision: both are removed from the screen. "Vào xóm" always works, with or without a camera; `skipPrejoin` stays a device setting changed in device settings.
- Reason: the camera toggle on the preview already covers entering without a camera, and the extra controls clutter the screen.

## Selects: ellipsis, and one width in setting rows (project owner decided 07/12/2026)

- Original choice: the spec did not say how wide a select is, so each one followed its label.
- Decision: a select shows one line and cuts a long label with an ellipsis; selects in setting rows are all 240 wide, enough for most labels.
- Reason: different widths in a column of settings look uneven.

## Failed-save toast text (project owner decided 07/12/2026)

- Original choice (`10-ui.md` §6.3): "Chưa lưu được. Đã trả lại như cũ."
- Decision: "Lưu thất bại", still with the "Thử lại" button; the change is still reverted.
- Reason: shorter.

## People panel actions are icons (project owner decided 07/12/2026)

- Original choice (`11-screens.md` S10): the row actions are listed by their names, with no form given.
- Decision: icon buttons with a tooltip and an `aria-label` carrying those names, on one line.
- Reason: text buttons wrap onto a second line in a 360 wide panel.

## Your own video tile has the same size (project owner decided 07/12/2026)

- Original choice (`11-screens.md` S10): your own tile is first in the strip and smaller than the others.
- Decision: it stays first and can be hidden, at the same size as the others.
- Reason: a smaller tile makes the strip look uneven.
- Your tile is marked by a filled `accent` "Bạn" label, not by a border: the border already means speaking, and the minimap already uses `accent` for you.

## Plain CSS instead of Tailwind, Radix confirmed (project owner decided 07/12/2026)

- Original choice (Platform list above, `10-ui.md` §9): Tailwind v4 mapping the semantic tokens through `@theme inline`; Radix UI primitives only proposed.
- Decision: no Tailwind. Styles are CSS files using the `--xom-*` tokens: CSS Modules (`*.module.css`) in `apps/web`, a stylesheet per component with `xom-` prefixed classes in `packages/ui`. Radix UI primitives are used for dialog, menu, tooltip, tabs, select and switch.
- Reason: tokens and shared components already keep the UI consistent; Tailwind adds a second naming layer to map and keep in step, and means rewriting working code. Radix is unrelated to styling and supplies keyboard behaviour, focus handling and ARIA.
- Cost: more CSS files and class names to choose; CSS Modules keep names from colliding.

## Owner/Admin may only rename a room; the mode is fixed by the template (project owner decided 07/12/2026)

- **Decided by**: the project owner, 07/12/2026.
- **Original** (spec/01 F-ADM-04, spec/05 `PATCH /spaces/:spaceId/zones/:zoneId`, spec/04 "Renaming and zone settings"): Owner/Admin change a zone's name, privacy and mode; a change to `quiet` sends a new `media:granted` with `canPublish: false`.
- **Changed to**: Owner/Admin may only rename a room. Changing the mode is dropped for good; the mode stays fixed by the map template. Changing `privacy` stays postponed (decision of 23/10/2026). `media:revoked.reason` loses `mode_changed`. The `talk`, `quiet` and `stage` behaviour and F-WLD-13 are unchanged.
- **Reason**: the owner does not want the mode of a room to be editable.
- **Cost**: a xóm cannot turn a talking room into a quiet one or the reverse; a different mode needs a different template zone.

## Notices are one short phrase (project owner decided 07/12/2026)

- Original choice (`10-ui.md` §3, `11-screens.md` S2, S7, S8, S20): errors say what happened and what to do next, so several notices were two sentences.
- Decision: a notice is one short phrase; the next step is a button or action, not a second sentence. S2: "Mở email để đăng nhập" with the countdown on the send button, "Email không hợp lệ", "Xác minh thất bại" + "Thử lại", toast "Đã đăng nhập: <email>" + "Đăng xuất". S7: "Xóm đã sẵn sàng". S8: "Lời mời đã hết hạn". S20: "Xóm đang gặp sự cố" + "Thử lại".
- Reason: long notices are tiring to read.

## Theme switch in the top bar (project owner decided 07/12/2026)

- Original choice (`10-ui.md` §8, `11-screens.md` common frame): the theme is chosen only in account settings.
- Decision: the top bar also has a theme switch (light, dark, follow system) that saves the same account setting.
- Reason: the setting was hard to find.

## The lobby chip shows only the name (project owner decided 07/12/2026)

- Original choice (`10-ui.md` §6.2, `11-screens.md` S10 room chip): outside rooms the chip reads "Sảnh · nói chuyện khi lại gần".
- Decision: it reads "Sảnh".
- Reason: shorter; the hint is not needed.

## The room chip drops the mode and people count (project owner decided 07/12/2026)

- Original choice (`10-ui.md` §6.2, `11-screens.md` S10): the room chip shows the room name, mode and number of people.
- Decision: it shows the room name and the lock switch; the mode label and the people count are removed.
- Reason: explanatory labels the owner does not want; the People panel already lists who is there.

## Zones are not drawn on the map (project owner decided 07/12/2026)

- Original choice (`12-world.md`, map indicators table): zone name labels at every zoom level, and a tint with an outline around each zone.
- Decision: the map shows no zone outline, tint or name. The room name stays in the room chip.
- Reason: the outlines and corner names clutter the map.
- Cost: the lock state of a zone is no longer shown on the map by the label; the lock switch in the room chip and the door show it.

## Character names above the head, in the HUD font (project owner decided 07/12/2026)

- Original choice (`12-world.md` indicators table): names under the feet; the canvas text used the system font.
- Decision: names are drawn above the head in the same font as the HUD (`font.sans`), medium weight, no outline. Names are DOM elements laid over the canvas and positioned from the camera each frame, so the text is rendered by the browser; speech bubbles stay in the canvas and sit above the name.
- Reason: the name was blurry, in a different font from the HUD, and was easy to miss under the feet.

## Minimum camera zoom 0.5 (project owner decided 07/12/2026)

- Original choice: presets down to 0.375 and 0.25 plus the fit-the-map zoom (`spec/12-world.md` §3.1), giving an overview where avatars become dots.
- Decision: the camera never zooms out below 0.5 (16 px/tile). The 0.375 and 0.25 presets are removed and the fit-the-map zoom is offered only when it is 0.5 or larger.
- Reason: the overview shrinks the map to a small picture in the middle of the screen, which is not useful.

## Room chip lock switch without a visible label (project owner decided 07/12/2026)

- Original choice: the room chip showed the text "Khoá phòng" next to the switch (`spec/10-ui.md` §6).
- Decision: padlock icon and switch only. The label stays as the switch's accessible name.
- Reason: the text made the chip crowded and cut the zone name.

## Shared zones cannot be locked (project owner decided 07/12/2026)

- Original choice: any `open` zone could be locked by a member standing in it (`spec/02-domain.md` §2, `zone.lock`).
- Decision: the coffee corner (`pantry`) and the quiet corners (`focus`, `quiet-corner`) are shared spaces and cannot be locked. The server refuses `zone:lock` there with `forbidden` and the room chip shows no lock switch.
- Reason: they are common spaces everyone must be able to enter.

## Textareas are not resizable (project owner decided 07/12/2026)

- Original choice: textareas could be resized vertically (`resize: vertical`).
- Decision: fixed size, no resize handle; long text scrolls inside the box.
- Reason: dragging the handle breaks the layout.

## Template cards: club house suits line (project owner decided 07/12/2026)

- Original choice: the Nhà CLB card read "Câu lạc bộ, cộng đồng, buổi chia sẻ 30–40 người" (`spec/12-world.md` §8).
- Decision: the line reads "Câu lạc bộ, cộng đồng". Templates that are not available yet show their name and the "Hợp với" line only; rooms and size appear once the template is available.
- Reason: the headcount promises something the template is not ready to deliver.

## Label of the `unlisted` visibility: "Giới hạn" (project owner decided 07/12/2026)

- Original choice: the label "Chỉ ai có link" (`spec/00-glossary.md`, `spec/02-domain.md` §2), with the design reading "Không liệt kê".
- Decision: the label is "Giới hạn" and its hint reads "Không hiện trong Khám phá. Ai có link của xóm đều vào được."
- Reason: "Chỉ ai có link" read as if the system had to know who holds the link.

## Theme choice "Hệ thống" and narrower menus (project owner decided 07/12/2026)

- Original choice: the theme choices read Sáng / Tối / Theo hệ thống and menus were at least 220 px wide.
- Decision: the third theme choice reads "Hệ thống", in the top-bar menu and in S18. Menus are at least 160 px wide (token `size.menu-min-width`).
- Reason: shorter labels and a menu that fits its content.

## Names on the map at mid zoom stay a bool (project owner decided 07/12/2026)

- Original choice: `spec/02-domain.md` §6.3 listed a future three-level `display.showNamesAtMidZoom` (`all` · `following` · `none`), and `spec/11-screens.md` S18 showed Mọi người / Bạn bè / Không ai.
- Decision: two choices only, "Hiển thị" (`true`) and "Không hiện" (`false`). The `following` level is dropped, the contract stays a bool.
- Reason: friends-only names add nothing the zone rule does not already cover.

## Reduced motion is a three-choice control (project owner decided 07/12/2026)

- Original choice: S18 showed "Giảm chuyển động" as one switch, but `reducedMotion` has three values (`system` · `on` · `off`, `spec/02-domain.md` §6.3).
- Decision: a three-choice control "Bật" / "Tắt" / "Hệ thống". "Hệ thống" follows the browser's `prefers-reduced-motion`.
- Reason: a switch could never return the setting to `system`.

## Space creation rate limit and Idempotency-Key cleanup (project owner decided 08/12/2026)

- Original choice: `spec/05-api.md` §6 did not say whether a 400 counts toward `POST /spaces` (5/day/user); `spec/06-data.md` said `idempotency_keys` are deleted after 24 hours without naming who deletes them, and `spec/03-architecture.md` §5 gave the table to the api only.
- **`POST /spaces` (5/day/user)**: a new request counts even when it ends in 400; only a request with the same user, `Idempotency-Key`, `operationId` and body as one already processed is free. The replay still returns the old response after the limit is reached. Reason: bad requests must not get around the limit on creating spaces, and a safe retry must not count twice.
- **Cleanup of `idempotency_keys`**: worker may only DELETE rows whose `created_at` is older than 24 hours; api still INSERTs the reservation and UPDATEs the response. The delete lives in the same service, `packages/services/src/shared/idempotency.ts`. Reason: retention is enforced without moving write ownership away from the existing service.
- **Schedule**: worker runs once at startup and then sweeps hourly with BullMQ; a row can live for almost 25 hours. The repeated job is stored in Redis, so a restarted worker keeps the schedule.

## Elevation and stairs, full version (project owner decided 08/12/2026)

- Original choice: `spec/12-world.md` described one flat plane.
- Decision: avatars have `(x, y, elevation)`; several elevations may overlap at one point; only stairs change elevation; the data is generic. Rules in `spec/12-world.md` §3.2.
- Approved together: people on different elevations still see, hear and chat as before; items can be used only on the same elevation; a click on overlapping elevations goes to the topmost visible one; no visual lift. Stage speaking rights (F-WLD-13) are not part of this work.
- Not chosen: raised areas without overlap, with the elevation derived from the position.
- Reason: stages, bridges and balconies need to work from data, including walking under a raised surface.
- Cost: movement, path finding, protocol, saved position, draw order and the design tool all gain a dimension.

## Zoom presets limited to 2, 1 and 0.5 (project owner decided 08/12/2026)

- Original choice: presets 2, 1.5, 1, 0.75, 0.625, 0.5 plus a fit-the-map zoom; screens under 480 px started at 0.75 (`spec/12-world.md` §3.1).
- Decision: only 2, 1 and 0.5 remain. The fit-the-map zoom is removed and screens under 480 px start at 0.5. The minimap button "Xem toàn cảnh" goes to 0.5.
- Reason: the art is 32 px per tile, so only whole ratios (2, 1, 0.5) keep every pixel the same size; the other zooms make pixels uneven and blurry.

## Minimum zoom 1: no zoom below the art size (project owner decided 08/12/2026)

- Original choice: presets 2, 1, 0.5 (decision of the same day), then linear filtering at 0.5.
- Decision: the presets are 2 and 1 only; the minimum zoom is 1 and it is the default on every screen size. The minimap no longer has a "Xem toàn cảnh" button and the Z shortcut for overview is removed; the minimap shows the whole map.
- Reason: at 0.5 nearest filtering drops every other pixel, so 1 px lines come out thick in some places and thin in others. Linear filtering at 0.5 fixed objects and characters but washed out the colours of the GPU tile layers (tested), and no other cheap fix exists (mipmaps need power-of-two textures).

## Hide the HUD (project owner decided 08/12/2026)

- Original choice: the spec had no way to hide the HUD; only the minimap "can be hidden".
- Decision: key H or "Ẩn giao diện" in the dock "…" menu hides the space card, room chip, video strip, account cluster and minimap. The dock, the side panel and notices (door, knock, connection) stay. The choice is stored per device (`xom.hud.hidden`).
- Reason: players want a clean view of the map.

## Interact key E and press interactions (project owner decided 08/12/2026)

- Original choice: the interact key was X (`spec/10-ui.md` §7.1) and `press` triggers were only drawn and stored, never run.
- Decision: the interact key is **E**. `press` runs for three kinds of items of `team_office`: the whiteboards of both meeting rooms (`ItemFunction` `whiteboard`), the camera (`recorder`) and the bookshelf of meeting room A (`shelf`). When the character's feet are inside the `interact` area the HUD shows a hint beside the character; with several items nearby it lists up to 3, nearest first (distance from the feet to the area centre), and E uses the nearest while a click uses any row. The data generator keeps items that have an `interact` area even without a collider. What each item does, and the realtime message for it, stay for a later feature (`TODO(spec/12 §4.3a)`).
- Reason: E is the usual interact key and leaves X free; a hint with a short list tells players what is reachable without guessing.

## Whiteboard library: Excalidraw instead of tldraw (project owner decided 08/12/2026)

- Original choice: the whiteboard (F-COL-01, `CollabDoc` `kind: 'board'`) is drawn with tldraw, synced through Yjs and Hocuspocus (`spec/01-product.md` §4.4, `spec/11-screens.md` S11, `spec/00-glossary.md` `Board`, and the "Collab" line of the stack decision above).
- Decision: the whiteboard is drawn with **Excalidraw** (`@excalidraw/excalidraw`, MIT). The server side does not change: `apps/collab` still syncs and stores a Yjs document in `collab_docs` through Hocuspocus. The F-COL-01 acceptance criteria stay as they are (10 people drawing, strokes on other machines ≤ 300 ms, offline work that merges without losing strokes, unchanged after reopening).
- Reason: the tldraw SDK needs a paid license key to run in production (trial, hobby for non-commercial use, or commercial with a yearly fee). The project owner has no license and will not buy one.
- Checked on 08/12/2026: `@excalidraw/excalidraw` 0.18.1 (21/04/2026), MIT, active repository, React 17 to 19 as peers (the web app uses React 19). Its host API has what S11 needs: `collaborators` (named cursors with colour), `onPointerUpdate`, `updateScene` with `captureUpdate: NEVER` for remote changes, `viewModeEnabled` for guests and phones.
- Cost: Excalidraw has no official Yjs binding (its own collaboration uses Socket.IO). The community package `y-excalidraw` (MIT, one maintainer, last commit 10/12/2024) has peer `@excalidraw/excalidraw ^0.17.6`, which does not match 0.18; its fork `@mizuka/y-excalidraw` (2.0.13, peer `^0.18.0`) has one maintainer and no review. Sync is per element, not per property: two people changing the same element at once keep one version; strokes are separate elements, so none is lost. How the binding is built (own thin binding following `y-excalidraw`, or a pinned dependency after a review) is decided in the web work for F-COL-01, not here; either way the document in `collab_docs` is the Yjs state the binding writes.
- Unchanged: Hocuspocus, Yjs, `collab_docs`, the document name `space/{spaceId}/board/{spaceItemId}`, Tiptap for notes, and S11 states (syncing, offline, view only).

## Pathfinding bound raised from 50 ms to 100 ms (project owner decided 08/12/2026)

- Original choice: `spec/01-product.md` F-WLD-02 said pathfinding on a destination click takes at most 50 ms.
- Decision: the bound is 100 ms; the test measures the worst target of the team_office map (best of 5 runs per target).
- Reason: on the shared CI runner the same code measures between 29 and 66 ms, so a 50 ms bound failed the build at random. Measured on a developer laptop the worst case is about 25 ms, and a click that takes 100 ms is still not noticeable.
- Cost: a real slowdown between 50 and 100 ms is no longer caught by the test.

## Empty xóm list in the left column (project owner decided 08/12/2026)

- Original choice: the empty list showed "Bạn chưa ở trong xóm nào" with a button (`spec/10-ui.md`, component table: empty state = illustration + 1 sentence + 1 button).
- Decision: the sentence is "Chưa có xóm"; the action is the same "+ Tạo xóm" row the list shows when it has xóms, not a separate button.
- Reason: the create action stays in one place and looks the same in both states.

## Wider steps between the dark theme surfaces (project owner decided 08/12/2026)

- Original choice (dark): `bg` #0E0E10, `bg-subtle` #141417, `surface` #1A1A1E, `surface-raised` #222227, `border` / `border-strong` #2B2B31 / #43434B, `border-control` #6E6E78, `text-subtle` #8E8E98.
- Decision: #0C0C0E, #16161A, #212127, #2C2C33, #36363E / #4C4C56, #767680, #9696A0. The light theme and the HUD cards do not change.
- Reason: the four surface levels looked the same on screen; `text-subtle` and `border-control` are lighter to keep their contrast on the new surfaces.

## Names and chat bubbles are HTML over the canvas (project owner decided 08/12/2026)

- Original choice: `spec/12-world.md` §6 drew every map indicator in Phaser.
- Decision: character names and chat bubbles are HTML elements placed over the canvas by the world view; the other indicators stay in Phaser.
- Reason: text drawn in the canvas looks blurred on high density screens; the owner asked for bubbles to be as sharp as names.

## Longer chat bubbles on the map (project owner decided 08/12/2026)

- Original choice: at most 2 lines (`spec/10-ui.md`), built as 90 characters and 180 px wide.
- Decision: at most 3 lines, 120 characters, 200 px wide. The zoomed-out bubble stays 1 line; the 4 second lifetime does not change.
- Reason: ordinary sentences were cut off.

## Destination marker for click-to-walk (project owner decided 08/12/2026)

- Original choice: the route was shown as faint dots only.
- Decision: four corners in the accent colour (no circle) frame the spot where the walk will stop (the clicked point, or the nearest reachable spot); they close in when set and then pulse until arrival. Reduced motion keeps it still.
- Reason: the clicked destination was hard to see.

## Chat channel "Tin riêng" is renamed "Trực tiếp" (project owner decided 08/12/2026)

- Original choice: the third chat channel was labelled "Tin riêng" (`spec/10-ui.md`, `spec/11-screens.md`).
- Decision: the label is "Trực tiếp" (Direct messages), and the "Cả xóm" channel is labelled "Xóm". The glossary's meaning does not change.
- Reason: the owner preferred this wording.

## Theme switch also in the in-xóm HUD (project owner decided 08/12/2026)

- Original choice: the theme could only be changed outside a xóm (top bar) or in Settings → Giao diện; the in-xóm cluster had wallet, bell and profile photo.
- Decision: the account cluster in a xóm gets the same Sáng / Tối / Hệ thống switch, between the wallet chip and the bell.
- Reason: the owner could not change the theme while inside a xóm.

## Profile tab "Đồ đã có" is renamed "Bộ sưu tập" (project owner decided 08/12/2026)

- Original choice: the third profile tab (S5) was labelled "Đồ đã có" (Owned items).
- Decision: the label is "Bộ sưu tập" (Collection). Its content does not change.
- Reason: the owner preferred this wording.

## Names on the map are cut with an ellipsis (project owner decided 08/12/2026)

- Original choice: the name above a character was never cut, so a long display name ran across the map.
- Decision: the name is at most 180 px wide and ends with an ellipsis when it does not fit.
- Reason: a long name covered the surroundings.

## Your own name on the map is highlighted (project owner decided 08/12/2026)

- Original choice: every name above a character looked the same.
- Decision: your own name is bold, in `accent-soft-text` on an `accent-soft` pill; other names keep the plain text colour. Names and chat bubbles on the map always use the light theme colours, in both themes.
- Reason: to tell which character is you, including in screenshots.

## An invalid look is rejected without saving (project owner decided 08/12/2026)

- Original choice: `spec/13-avatar.md` §6: "If wrong, replace with the default of that layer and return an error."
- Decision: `PUT /me/look` returns an error and writes nothing. Reading a stored look still replaces a wrong layer with that layer's default.
- Reason: a rejected request that still changes the user's outfit is confusing, and reading already repairs a broken stored look.
- Cost: saving no longer cleans a broken stored value by itself.

## Elevation changes the draw order only under a bridge (project owner decided 08/12/2026)

- Original choice: `spec/12-world.md` §3.2: "The draw order puts a higher elevation above a lower one, then sorts by `y`."
- Decision: the order is by `y`; a higher elevation is drawn above a lower one only on a floor that has walkable room under it.
- Reason: an avatar standing on the ground in front of the stage had its head covered by the podium on the stage.

## Diện mạo tabs are "Bộ sưu tập" and "Cửa hàng" (project owner decided 08/12/2026)

- Original choice: "Đồ của tôi" (My items) and "Cửa hàng đồ mặc" (Wearables shop).
- Decision: "Bộ sưu tập" (Collection, the same label as on the profile) and "Cửa hàng" (Shop).
- Reason: shorter labels, and one name for owned items across screens.

## The character stands at the right of the profile header (project owner decided 08/12/2026)

- Original choice: `spec/11-screens.md` S5: "The character portrait appears next to the photo."
- Decision: the whole character, with no frame, stands at the right side of the header card. The follow and message buttons move under the counts.
- Reason: photo and portrait side by side compete with each other, and a portrait box crops the character.

## Explore cards get a "Tham gia" button (project owner decided 09/12/2026)

- Original choice: `spec/11-screens.md` S6 listed "Theo dõi" and "Vào xem" on each xóm card, with no way to join from Explore.
- Decision: a card shows "Tham gia" next to "Vào xem" to a non-member of an `open` xóm. A member sees "Vào xóm". An `approval` xóm shows "Cần được duyệt" and "Vào xem" until join requests exist (#134). "Theo dõi" is left out of v1 (follow is outside the v1 scope).
- Reason: `POST /spaces/:spaceId/members` (#120) lets anyone join a public or unlisted `open` xóm, and Explore is where people find one.

## Whiteboard connection permission and `CollabDoc` data (project owner decided 09/12/2026)

- **Decided by**: the project owner, on 09/12/2026, answering #212 and #237.
- **Original**: `spec/03` said `apps/collab` "handles no permissions beyond checking the token on connection", while `spec/05` §2 said "verified with JWKS + space permission"; the two passages disagreed. `spec/05` §8 had `POST /spaces/:spaceId/collab-docs` (`createCollabDoc`), but only apps/collab may write `collab_docs` (`spec/03`), and `CollabDoc` has `title` and `zoneId` that the table does not.
- **Changed to**: apps/collab checks the token (JWKS) and reads the member's role once on connection (a guest is view only), with no per-message check. It listens to `member.left` on the EventBus and closes that person's connections, because F-ADM-05 asks that a removed member loses access within 2 seconds. `createCollabDoc` is removed; a whiteboard document exists when its `space_items` row (function `whiteboard`) exists, and apps/collab creates the `collab_docs` row on the first save. `title` and `zoneId` of `CollabDoc` are read from `space_items` (api reads only). `text_preview` stays empty until the web decides how Excalidraw maps onto Yjs.
- **Reason**: one reading of the two passages, a removed member cannot keep editing, and no new column or second writer of `collab_docs` is needed.
- **Cost**: the `member.left` link needs #133 (it publishes the event); `createCollabDoc` must leave `packages/protocol` in a small contract pull request.

## Xóm time zone contract: staged rollout (project owner approved in the review of #126)

- On 23/10/2026, nhhoang4075 approved `Space.joinPolicy`/`Space.timezone` as optional and `spaces.timezone` as nullable in the contract PR that merges before its producer. No fake time zone is assigned; the producer fills new and old xóms before the feature is turned on, following the decision on filling existing xóms above.
- **Pending time zone columns** (approved by nhhoang4075 on 08/12/2026, comment on #126). **Original**: `spec/06-data.md` listed only `timezone` and `timezone_changed_at` on `spaces`. **Changed to**: `pending_timezone` and `timezone_effective_at` in the same migration, with a CHECK that both are null or both are set; `timezone` stays the effective time zone and `timezone_changed_at` is the latest change request. The two pending fields are not added to the DTO yet. **Reason**: a change takes effect at the next 00:00 in the old time zone (`02-domain.md` §6.5), so the chosen time zone and that moment must be stored until then.
- **Time zone name list** (changed by nhhoang4075 on 24/10/2026, second review of #126, commit `9b262d8`). **Original**: accept exactly the spelling of `Intl.supportedValuesOf("timeZone")`, plus `UTC`. **Changed to**: a fixed list kept in the repo (`packages/protocol/src/timezones.ts`, generated by `bun run --filter @xom/protocol gen:timezones` from tzdata's `zone.tab`) plus `UTC`, matched exactly: no lowercase spelling, and aliases only through the table in the next point. Names are only ever added to the list, never removed, because `Space.timezone` in responses is checked against it. **Reason**: the result of `Intl` changes with the OS and the ICU version (on macOS `Asia/Saigon` is valid and `Asia/Ho_Chi_Minh` is rejected, Linux the opposite), so the spec's default time zone was rejected on macOS while Linux CI did not catch it; `Intl.DateTimeFormat` cannot be used either, because ECMA-402 compares names case-insensitively.
- **One time zone schema with an alias table** (decided by nhhoang4075 in the review of #126 on 30/11/2026; where the table lives decided on 08/12/2026, comment on #126). **Original**: `Space.timezone` had its own schema with no alias, `UserSettings.timeZone` was any string of 1 to 64 characters, and the 30/11 review put the alias table in `packages/core`. **Changed to**: one schema, `TimeZone` in `packages/protocol/src/primitives.ts`, for both `UserSettings.timeZone` and `Space.timezone`. The alias table `TIMEZONE_ALIASES` sits next to `TIMEZONES` in `packages/protocol/src/timezones.ts` and starts with `Asia/Saigon` → `Asia/Ho_Chi_Minh` and `Europe/Kiev` → `Europe/Kyiv`. A request takes a canonical name or an alias and the canonical name is what gets stored; an unknown name returns 400. **Reason**: #128 copies the owner's `UserSettings.timeZone` into `Space.timezone`, so both must use the same list; the table cannot live in `core` because `core` depends on `protocol`.
- **Stored `UserSettings.timeZone` on read** (decided by nhhoang4075 on 08/12/2026, comment on #126). **Original**: `services/users/settings.ts` accepted any name `Intl.DateTimeFormat` took (lowercase spellings and names that only exist on some machines included) and returned the stored text unchanged. **Changed to**: on read the stored value is matched without regard to letter case and an alias becomes its canonical name (`asia/tokyo` → `Asia/Tokyo`); when nothing matches, `Asia/Ho_Chi_Minh` is used. The strict check applies to requests only. **Reason**: rows saved under the old check would otherwise make `UserSettings` responses fail the strict schema.
- **Old `Intl` names and the web list** (decided by nhhoang4075 on 08/12/2026, comment on #126, option A). **Original**: `TIMEZONE_ALIASES` held only `Asia/Saigon` and `Europe/Kiev`, and the web settings page listed `Intl.supportedValuesOf("timeZone")` (445 names, 26 of them outside `TIMEZONES`, which a PATCH rejects). **Changed to**: the alias table also maps the old names `Intl` lists to their canonical names (`Africa/Asmera`, `America/Buenos_Aires`, `America/Catamarca`, `America/Cordoba`, `America/Jujuy`, `America/Mendoza`, `America/Coral_Harbour`, `America/Godthab`, `America/Indianapolis`, `America/Louisville`, `Asia/Calcutta`, `Asia/Katmandu`, `Asia/Rangoon`, `Atlantic/Faeroe`, `Pacific/Enderbury`, `Pacific/Ponape`, `Pacific/Truk`); `Etc/GMT±n` gets no alias and reads as the default. The web settings list is `TIMEZONES` from `@xom/protocol`. **Reason**: a user who saved `Asia/Calcutta` would otherwise be moved to `Asia/Ho_Chi_Minh` without notice, and the web must only offer names the server accepts.

## The incoming quality "Tiết kiệm dữ liệu" is labelled "Tiết kiệm" (project owner decided 09/12/2026)

- Original choice: `spec/01-product.md` F-MED-06 and `spec/11-screens.md` (Device settings): receive "Tự động/Tiết kiệm dữ liệu/Chỉ âm thanh" (Auto/Data saver/Audio only).
- Decision: the label is "Tiết kiệm" (Saver). The stored value `data_saver` stays and the contract does not change.
- Reason: the same label as "Tiết kiệm" of the outgoing quality.

## The first Railway deployment uses a separate database `xom_dev` (project owner decided 09/12/2026)

- Original choice: keep the data of the first Railway deployment in a schema `dev` of the shared Postgres service (`DATABASE_SCHEMA=dev`).
- Decision: the first Railway deployment keeps its data in a separate database `xom_dev` inside the shared Postgres service, so production data never mixes with it.
- Reason: schema `dev` was considered and rejected because the existing migrations hard-code the public schema.

## A video meeting screen is added as S11b (project owner decided 09/12/2026)

- Original choice: `spec/11-screens.md` only listed a "video grid view" as an overlay (HUD table) and a "Xem lưới" button on the video strip; there was no screen for it, and the whole overlay row said the video strip shrinks into a corner column.
- Decision: a screen S11b with a Grid and a Spotlight layout, at most nine tiles per page with pagination, a centred last row for an odd count, and the video strip hidden while it is open (the grid replaces it). The mock is in `design/ui-screens.html` (boards "S11b").
- Reason: the strip of 6 small tiles is not enough for a meeting; the whiteboard has its own screen and the video meeting needs one too.

## The video meeting screen has no "alone" text and ends above the dock (project owner decided 09/12/2026)

- Original choice: S11b showed "Chưa có ai khác trong phòng" under your tile when you were alone, and the overlay ran down to the screen edge behind the dock.
- Decision: no text when you are alone, only your own tile; the overlay ends above the dock instead of sharing its edge.
- Reason: the text added noise, and the overlay edge and the dock edge overlapped and looked broken.

## In the video meeting screen you can pick who is the main tile (project owner decided 09/12/2026)

- Original choice: Tâm điểm always showed the speaker (or the first other person) as the main tile.
- Decision: clicking a tile in the side column, or in the grid, pins that person as the main tile; clicking the main tile removes the pin.
- Reason: you want to look at a chosen person, for example yourself or someone who is quiet.

## The economy is scheduled after the v1 core loop, in three phases (project owner decided 10/12/2026)

- **Original** (decision of 24/10/2026): the whole economy (ECO-01–06) and P0 gamification (GAM-01–03) were moved to a later version, not scheduled; the wallet, fund and shop issues (#106–#108) were paused.
- **Changed to**: the economy is scheduled right after the v1 core loop, in three phases (`01-product.md` §4.15): A earning (ECO-01, ECO-02 from gatherings and whiteboard contributions, GAM-02), B fund (ECO-03, ECO-06, GAM-01), C shop up to 500 Xu (ECO-04). Voting (ECO-05) and so the purchase of items above 500 Xu, construction projects (GAM-03), ECO-07–09 and every P1/P2 of ECO and GAM stay in later versions.
- **Scope of the phases**: logic only (worker, services, REST endpoints, realtime messages). The web screens of the economy (wallet chip and page, fund panel, shop) are not part of them; the project owner builds them later. A pull request that mixes both is split: the logic is accepted, the screen waits (for example the `/me/wallet` page of #262).
- **Reason**: most of the core loop is built, and the economy foundation already exists in `main` (pure rules in `packages/core`, tables, `grantReward`, `purchaseSpaceItem`, contracts); what is missing is the worker consumers, the write endpoints and the UI.
- **Unchanged**: the P0/P1/P2 priority and the acceptance criteria of every feature; a feature that enters a phase is done completely according to its acceptance criteria.
- **Cost**: until F-FOC-01 emits `focus.ended` the main source of Xu (focus) is missing, so early on Xu comes only from gatherings and whiteboard contributions. The remaining v1 work (document cabinet, space settings, realtime chat and focus in world, issue #105) is not finished yet and runs in parallel.
- **Still open** (not decided here): the reply of a purchase above 500 Xu before voting exists (the contract says `202 vote_required` with a vote); the numbers marked "proposed" in `02-domain.md` §3 stay as written until real data suggests a change.

## Idempotency-Key on Xu operations: two layers (project owner decided 10/12/2026)

- **Original** (`05-api.md` §5, `06-data.md` §2): Xu operations stored the key only in `ledger_entries.idempotency_key`; table `idempotency_keys` was for other operations.
- **Problem found**: the ledger has no place for the body hash or the `operationId`, so for a Xu endpoint the spec's own rows could not be met (same key with a different body or endpoint gives 409, a resend returns the exact old response, a missing key gives 400). The key was also global and raw: another user, or a key shaped like a worker reward key (`gathering:…`), could collide with it.
- **Changed to**: every endpoint with an `Idempotency-Key` goes through the shared `idempotency_keys` flow (reserve before running, store the response in the same transaction). Xu operations also write the ledger key as `{operationId}:{userId}:{key}` in that transaction. The ledger key stays UNIQUE and permanent; worker rewards keep using only the ledger key derived from the BusEvent.
- **Reason**: the table is cleaned after 24 hours, so the ledger key is the only guard against a second charge on a late resend, and the table gives all endpoints the same behaviour.
- **Cost**: one more row per Xu request, in the same transaction; no migration.

## Editing a xóm: open points of #128 (project owner decided 10/12/2026)

nhhoang4075 approved the seven points Bảo raised on #128 (comment on #128, 10/12/2026). The spec (`02-domain.md` §2.3 and §6.5, `05-api.md` `PATCH /spaces/:spaceId`) did not state them.

- **Creator's time zone that is not a known name.** Original: not stated. Decision: match it with `matchTimeZone` (letter case ignored, alias to canonical name) first; only when nothing matches use `Asia/Ho_Chi_Minh`. Never store a value that would make a response fail. Reason: same reading rule as `UserSettings.timeZone`.
- **`joinPolicy: approval`.** Original: allowed by the contract. Decision: 400 `validation_failed` (`field: joinPolicy`) with `TODO(spec/02 §2.3)` until the join request flow (#124) is built. Reason: that flow is not in v1, and a xóm nobody can join must not be possible.
- **`joinPolicy` on a `private` xóm** (stored as private, or set to private in the same request): 400 `validation_failed`. Reason: private xóms are invite only (`02-domain.md` §2.3).
- **Time zone edge cases.** Sending the value already chosen changes nothing and is not counted. Going back to the effective time zone while another one is pending cancels the pending one and counts as a change. A xóm with no time zone takes the requested one at once.
- **Pending to effective.** Original: not stated. Decision: computed on read (once `timezone_effective_at` has passed, `Space.timezone` is the new one), saved by the next write of the row; no worker job. Every reader uses the one function `effectiveSpaceTimezone`. Reason: no extra job for a value that is cheap to compute.
- **`photoKey` (original WebP-only rule, superseded 14/12/2026; see “Space photo upload formats” below).** Same rules as the profile photo: at most 2 MB, `image/webp`, must exist in the object store, the old object is deleted after the change. A separate upload endpoint uses a WebP-only space-specific request schema.
- **`spaces.timezone` NOT NULL.** Left to a later PR; this one only fills existing xóms (`0017_backfill_space_timezone`).

## Document cabinet: restore and search in v1 (project owner decided 09/12/2026)

- **Original:** F-FIL-01 lists "search by name" and F-FIL-04 "can be restored within 30 days (Owner/Admin)", but `05-api.md` had no operation for either.
- **Decision** (nhhoang4075, comment on #114, 09/12/2026): both are P0 in v1, so a small contract PR adds them before the service. `restoreFile` is `POST /files/:fileId/restore` for owner/admin; it answers 409 `conflict` when the file is not deleted and 404 `not_found` once 30 days have passed. `listSpaceFiles` gets `q`: the name contains it, letter case ignored.
- **Trash list** (proposed by Bảo in the contract PR, approved by nhhoang4075 on 10/12/2026, comment on #268): `listSpaceFiles` gets `deleted=true`, the trash (files deleted within the last 30 days), owner/admin only, so they can find what to restore without a new endpoint.
- **Reason:** both features are in the v1 scope; the contract comes before the code.

## CollabDoc carries the template object key (coordinator, by the owner's delegation, 11/12/2026)

- **Original** (`05-api.md` `GET /spaces/:spaceId/collab-docs`): `CollabDoc` had `spaceItemId`, `zoneId` and `title`, with no way to tell which object on the map a board belongs to.
- **Changed to**: `CollabDoc.templateObjectKey: string | null`, read from `space_items.template_object_key` (`null` for a bought whiteboard). Additive, no breaking change.
- **Reason**: the web must match a whiteboard on the map to its board to open it (issue #280).
- **Decided by**: the coordinator, under the owner's delegation for this issue.

## Built-in SpaceItems of the templates (project owner decided 11/12/2026)

Issue #280: `createSpace` created no `space_items`, so no whiteboard had a board. The project owner approved the coordinator's three proposals on 11/12/2026.

- **team_office template objects follow the drawn map.** Original data: the named `items` of `design/world-layout.team_office.compact.json` had `meeting-a-whiteboard` at tile (6,3) and `meeting-b-note-board` (`note_board`) at (19,3), while the drawn whiteboards (`item_09`, anchor bottom-left at px (224,128) and (608,128), so tiles (7,3) and (19,3)) are the two objects the web lets players use. Decision: `meeting-a-whiteboard` at (7,3) and `meeting-b-whiteboard` (`whiteboard`, no longer a `note_board`) at (19,3), zones `meeting-a` and `meeting-b`. Reason: the data must name the objects players see, so each drawn whiteboard has one board.
- **Cabinet and calendar use the design file positions for now.** Original data: `lobby-cabinet` (30,1) and `lobby-calendar` (36,1), neither drawn on the map, and (36,1) is next to the entrance door. Decision: create their rows at those positions now (spec/12 §4.5 requires them); drawing them and fixing their positions is later work. Reason: the document cabinet and calendar features need the rows; the position can change later without a new key.
- **club_house, class_hall and cozy_house stay without built-in items** until they have a drawn map, with `TODO(spec/12 §4.5)` and issue #285. Original: spec/12 §4.5 requires them in every template. Reason: those templates still use the test map geometry, so there is no object to place.

## Whiteboard Library per xóm (project owner decided 12/12/2026)

- **Original:** the web kept the Excalidraw Library in the browser (localStorage), so every member had a different Library and nothing was shared.
- **Changed to:** one list per xóm, stored by api in the table `whiteboard_libraries` (one row per space: `items` jsonb, `version`, `updated_by`, `updated_at`) and exposed as `GET` and `PUT /spaces/:spaceId/whiteboard-library`. Read by any member or guest; written by owner/admin/member (`collabAccess`, a guest is view only). `PUT` is a compare-and-set on `version` (`baseVersion`): a mismatch is 409 `conflict` and changes nothing. There is no server-side merge: the client merges by item id and retries. At most 200 items, request body at most 1 MiB.
- **Reason:** every member sees the same shapes on every whiteboard of the xóm.
- **Rejected, option A:** a second Yjs document on apps/collab. It needs a new `collab_docs` kind and more authorisation code in the collab server for what is a small, rarely edited list.

## Whiteboard pages per xóm (project owner decided 12/12/2026)

Issue #297 (F-COL-07).

- **Original:** each `whiteboard` SpaceItem had exactly one drawing, the doc `space/{spaceId}/board/{spaceItemId}`. A drawing could not be kept apart from its whiteboard, and could not be opened on another whiteboard.
- **Changed to:** a drawing is a **page** that belongs to the xóm (`BoardPage`, table `board_pages`, at most 30 per xóm, proposed number). A whiteboard (`Board`) shows one page at a time through `space_items.board_page_id` (nullable, unique). The doc name keeps its shape, `space/{spaceId}/board/{boardPageId}`. Existing boards become pages with `id` = their old `spaceItemId`, so no doc is renamed or copied.
- **One page, one Board.** A page is on at most one Board. A page someone has open is *in use* and cannot be moved to another Board; a page nobody has open can be shown on this Board (the Board that held it is left with no page). "In use" is decided by the server: apps/collab counts the connections to the doc and api asks it (internal call), the client never decides. Two simultaneous attempts: one wins (decision in one transaction), the other gets 409 `conflict`.
- **Duplicate.** Any page can be duplicated, also one in use: an independent copy named `<name> (bản sao)`, kept in the xóm and shown nowhere until someone shows it. apps/collab copies `yjs_state` because it is the only writer of `collab_docs`.
- **Permissions.** Owner, admin and member create, rename, delete, duplicate and show pages; a guest only looks (`collabAccess`). Deleting a page is final (the UI asks first) and is refused while the page is in use.
- **Details left to the implementer (inside this design):** a Board with no page creates an empty page when someone first opens it (counts toward the 30; at the limit it offers choosing or duplicating only); exact error codes and field names.
- **Channel api to collab (project owner chose option A, 12/12/2026):** the internal calls (count the connections to a page doc, copy a drawing, delete the drawing of a deleted page) are HTTP routes under `/internal/` on the collab server, guarded by a shared secret in the `x-collab-internal-secret` header (`COLLAB_INTERNAL_SECRET`, compared in constant time). Collab refuses every internal call when the variable is not set; api (`COLLAB_INTERNAL_URL` + `COLLAB_INTERNAL_SECRET`) treats a page as in use when either is missing, on a timeout (3 s) or on any error. Part of "Details left to the implementer".
- **"In use" means opened by someone other than the caller** (found by the UI testing, 12/12/2026): the caller is always connected to the page of the Board they are looking at, so counting their own connections made every `PUT` answer 409. The api asks collab for the distinct user ids on the doc and ignores the caller; several tabs of one user are one person. `inUse` in `GET /spaces/:spaceId/board-pages` is also read for the viewer. Part of "Details left to the implementer".
- **UI:** the page picker inside the whiteboard overlay was tried by the owner as a demo on 12/12/2026 and approved ("ok rồi, làm tiếp"); the final screen is in `spec/11-screens.md` S11.
- **Reason:** the owner wants to keep what is drawn and open it later from any meeting room; two rooms must not edit one page at the same time.
- **Rejected:** opening one page on several Boards at once (Yjs would merge it, but two rooms would draw over each other unaware); a "take it" button that moves a page that is in use (it would change a Board under people who are drawing).

## Overlay close button is icon-only (project owner decided 12/12/2026)

- **Original:** the whiteboard and the video grid overlays closed with a button labelled "Đóng (Esc)" (`11-screens.md` S11, S11b).
- **Changed to:** an icon button (X) with `aria-label="Đóng"` and the tooltip "Đóng" with the key Esc; no text label.
- **Reason:** the label took space in the top bar and the X already says it; the tooltip keeps the shortcut visible.

## Setting `focus.autoJoinZoneRhythm` (project owner approved 27/12/2026, #369)

- **Decided** (project owner nhhoang4075, 27/12/2026, comment on PR #552): the setting `focus.autoJoinZoneRhythm` (`ask` · `always` · `never`, default `ask`) is approved.
- **Original:** `02-domain.md` §6.1 listed the key under "Not yet in the contract", to be added with shared rhythms (F-FOC-03). `11-screens.md` S18 already shows its three choices.
- **Design:** `UserSettings.focus.autoJoinZoneRhythm` is `ask`, `always` or `never`, default `ask`; settings saved without the key read as `ask`. Only the web reads it, as decided on 12/12/2026: the server never joins anyone by itself.
- **Behaviour on entering a zone with a running rhythm:** `ask` shows "Nhập nhịp"; `always` sends `rhythm:join` once for that entry; `never` shows the rhythm without "Nhập nhịp". A rhythm that starts while the person is already in the zone is not joined by itself, and leaving a rhythm by hand is not undone until the next entry (implementer's choice).
- **Reason:** without the key the web cannot know whether to join, and the settings page shows a control that does nothing.

## Joining a shared rhythm starts a focus session (project owner decided 12/12/2026)

- **Original:** `04-realtime.md` §10 said the shared rhythm and the focus session are independent, so joining a rhythm does not start a session. `02-domain.md` §4.2 ("Joining midway ... starts a session with the zone's rhythm"), `11-screens.md` L7 step 2 and the setting "joining a shared rhythm: ask every time / always join / never join" all say joining starts a session.
- **Changed to:** the three agree and `04-realtime.md` §10 is corrected to match them: joining starts a focus session that follows the zone's cycle when the person has none; an existing session takes the zone's rhythm and keeps its id. The server never joins anyone by itself; the setting decides whether the web sends `rhythm:join`.
- **Reason:** three places and a user setting already assume it, and the line in `04` was marked proposed.
- **Also confirmed, no spec change:** starting a focus session from another tab or xóm ends the old one with `replaced` (`02-domain.md` §4.1, `04-realtime.md` §10); `focus_active` is only for a start request on a session that is already running in the same tab.
- **PR #276 review (12/12/2026):** world identifies the starting tab by its WebSocket connection. Recovery stores when the connection was last seen and the timeline of rhythm changes with their cycle anchors so breaks remain excluded after a restart. Previously the data spec listed only the current rhythm, which could not reproduce earlier segments.
- **Migration `0026_focus_ended_bus_pending` (PR #276, 13/12/2026, entry requested in the project owner's review):** `focus_sessions.ended_bus_pending` (boolean, default `false`, may be `true` only on an ended row) marks a session whose `focus.ended` BusEvent has not been published yet. World sets it in the same update that ends the session and clears it once the publish succeeds; on start it republishes every pending row with the focus session id as the event id, so the worker deduplicates a repeat. Without it a world restart between ending a session and publishing the event would lose the focus reward, which breaks "rewards are not lost when the worker restarts" (`01-product.md` §5 Stability) and the delivery rule in `06-data.md` §3. A partial index on `(ended_at, id)` keeps the start-up scan to the pending rows. Before the rebase onto `main` the two migrations of this PR were numbered 0024 and 0025; `0024_recordings` took 0024, so they are now `0025_focus_session_rhythm_history` and `0026_focus_ended_bus_pending`.

## Chat mentions (project owner decided 12/12/2026)

- **Original:** ChatMessage text could contain a readable `@name`, but messages, stored rows and `chat.sent` had no mention data.
- **Changed to:** `chat:send` accepts `mentions`, an array of up to 10 user IDs; omission means `[]` while the web is built. The server removes duplicates, the sender and nonmembers, and in a private zone removes anyone without permission to enter. Nonempty DM mentions and 11 submitted IDs get `validation_failed`. Text keeps the readable `@name`; validated IDs are authoritative. The IDs are stored in `chat_messages.mentions` and returned by `RtChatMessage` and all REST chat history DTOs. The content-free `chat.sent` event carries the validated IDs so the worker can create `mention` notifications. The worker remains the only creator of notifications and respects existing notification settings.
- **Reason:** a readable name alone cannot identify a member reliably or create an accurate notification; server validation prevents a client from naming nonmembers or private-zone outsiders. The optional send field lets the existing web client continue to send chat until its mention UI is ready.

## Chat @all (project owner requested 12/12/2026)

- **Original:** chat supported per-user `mentions` only.
- **Changed to:** `chat:send` gains optional `mentionAll`, default `false`; `RtChatMessage`, REST `ChatMessageDto`, `chat.sent` and `chat_messages.mention_all` carry the value. Only Owner/Admin may set it to `true` in space and zone channels; a member or guest gets `forbidden`, and a DM with `mentionAll: true` gets `validation_failed`. The audience is everyone who can see the message: all members in the space channel or people standing in the zone in the zone channel. The worker fans out notifications from `chat.sent` and applies existing notification settings.
- **Reason:** groups need a way to notify the full audience when needed; limiting @all to Owner/Admin avoids spam to everyone.

## Shared spaces on public profiles (coordinator decided 12/12/2026)

- **Original:** the profile response had no shared-space list. The feature brief asked for current shared spaces and an empty list for a blocked pair.
- **Changed to:** `Profile.sharedSpaces` lists current spaces where both the viewer and profile user are members, ordered by the viewer's `space_members.created_at` descending; `lastVisitedAt` is null because membership has no visit timestamp. It is empty for anonymous viewers, the profile owner, or when no space is shared. Removed and banned memberships are excluded. User-block filtering is deferred until block support exists; `sharedSpaces` is not filtered by `privacy.dmFrom`, which remains enforced by the DM send path (`checkDm`).
- **Reason:** main has no user-block table or check, so adding one here would introduce a separate feature and data model. The membership list is sufficient to select the space used to route a DM; message sending still checks the recipient's configured DM audience.

## Unstuck (project owner requested 12/12/2026)

- **Before:** an avatar stuck in a doorway had no way out.
- **Changed to:** the client sends `avatar:unstuck` with a `clientMsgId` and no coordinates. The server selects a free position from `Map.spawns` in the unlocked lobby, outside every zone, and on a different tile when multiple positions exist. The spawn picker must reject blocked and occupied positions. The server clears buffered inputs and the active intent; the new position appears in the normal delta. Leaving a zone uses the ordinary exit path so zone notifications, media revocation and visit facts are preserved. Limit to one request per 10 seconds per user and per space, plus the per-connection message limit.
- **Reason:** an avatar was trapped in a doorway with no recovery action; the server must choose the destination and preserve the same zone-exit effects as walking out.

## Locked rooms have no Owner/Admin bypass (project owner decided 12/12/2026)

- **Original:** `02-domain.md` §2.2 let Owner/Admin walk straight into a locked zone with a notice. The shared door could open for an allowed avatar near it while another person outside remained blocked by the zone boundary.
- **Changed to:** Owner/Admin ask to enter like anyone else; accepted requests and event passes keep their existing entry rule. Someone inside a locked zone must send `zone:unlock` before leaving. Owner/Admin may unlock from outside with `zone:unlock {zoneId}`; without `zoneId`, the message targets the sender's current zone. `via: admin` remains in `ZONE_ENTRY_KINDS` only for old rows; new entries do not produce it. The shared door stays open while any avatar's foot box overlaps its closed collider, then closes after all overlapping avatars clear and no nearby person passes its gates.
- **Reason:** the project owner said the privileged path was excessive and could create more bugs. A shared door state lets one avatar open the door for people who remain blocked by the zone entry rule.
- **Coordinator clarification (12/12/2026):** add optional `zoneId` to `zone:unlock`; outside Owner/Admin may target a zone, while a person without that role is rejected with `forbidden`. Omitting `zoneId` keeps current-zone behavior. Accepted requests and event passes continue to allow entry. Keep the shared door's overlap safety hold and close after the avatar clears.

## Locked zones unlock when nobody inside can unlock them (project owner nhhoang4075 decided 12/12/2026)

- **Original** (`02-domain.md` §4.3 and `04-realtime.md` §8): a locked zone unlocks automatically only when the last person leaves (`zone:unlocked {reason: emptied, byUserId: null}`), including disconnection over 2 minutes.
- **Problem found**: a guest cannot unlock (`zone.unlock` is allowed to Owner/Admin or a member in the zone). If the member who locked a zone disconnects for over 2 minutes while a guest remains, the zone stays locked and nobody inside can unlock it.
- **Changed to**: a locked zone also unlocks within the same ≤ 2 s tick when people remain inside but none may unlock it (all remaining occupants are guests/visitors). It sends `zone:unlocked {reason: no_unlocker, byUserId: null}`. Owner/Admin occupants count as able to unlock. Pending knock requests are cancelled as for `emptied`; an empty zone continues to use `reason: emptied`.
- **Reason**: a guest should not have to wait for Owner/Admin when nobody inside can unlock the zone.

## The locked-door hint has no visible text (project owner nhhoang4075 decided 12/12/2026)

- **Original** (`11-screens.md` Lock room row): when someone inside stands at the door of a locked room the card shows the text "Phòng đang khoá. Mở khoá để ra" next to the padlock icon and the unlock button.
- **Changed to**: the card shows only the padlock icon and the "Mở khoá" button. The sentence stays as the card's accessible name (screen readers), not as visible text.
- **Reason**: the project owner found the visible sentence too long; the icon and the button are enough.

## Read profile photos from the private object store (project owner decided 12/12/2026)

- **Original:** `spec/06-data.md` defines private object storage and signed reads, but `spec/05-api.md` had no photo read endpoint; the web built public file URLs from `photoKey`.
- **Changed to:** add public `GET /photos/*key`, accept only exact user profile photo keys, and redirect to `ObjectStore.presignGet` with a 1-hour expiry and `Cache-Control: public, max-age=1800`. No database read is needed for user photos.
- **Superseded on 14/12/2026:** the route returned 404 for space photo keys because an `<img>` request cannot send the in-memory Bearer token and a public cached redirect could not verify membership in a private space. The project owner later decided that space photos are public assets.
- **Original reason (superseded):** a private R2 bucket needs the API to issue signed reads; user profile photos are public, but private space photos were intended to follow space visibility.

## Space photos (project owner decided 14/12/2026)

- **Original:** `GET /photos/*key` returned 404 for space photo keys to protect the privacy of private spaces.
- **Decided:** space photos are served publicly like user profile photos. `GET /photos/*key` accepts `spaces/{spaceId}/photo/{uuidv7}.webp` or `.jpg` and redirects to a 1-hour signed read URL with `Cache-Control: public, max-age=1800`; the extension selects the content type and no per-space authorization is required.
- **Who:** project owner, 14/12/2026: “It is only a photo. Why should the whole photo be private?”
- **Reason:** it is only an image, and the key is unguessable.

## Space photo upload ticket (WebP-only rule superseded 14/12/2026)

- **Original:** the space photo key and update rules allowed only `image/webp`, while no upload-ticket endpoint existed.
- **Superseded:** the WebP-only choice is superseded by the “Space photo upload formats” decision below. Keep this entry as history.

## Space photo upload formats (project owner decided 14/12/2026)

- **Original:** space photo upload tickets accepted only `image/webp` under a WebP-only request schema.
- **Decided:** `POST /spaces/:spaceId/photo-uploads` reuses the shared `PhotoUploadRequest` and `PhotoUploadResponse`, accepting `image/webp` and `image/jpeg` with the same 2 MB limit as user photo uploads. Tickets last five minutes. Keys use `spaces/{spaceId}/photo/{uuidv7}.webp` for `image/webp` and `.jpg` for `image/jpeg`; `PATCH /spaces/:spaceId` validates the key belongs to that space, that the object exists and is within the size limit, and that its content type matches the extension. Public photo reads select the content type from the extension.
- **Who:** project owner, 14/12/2026: “ok giữ webp và jpeg” (“okay, keep WebP and JPEG”). This decision supersedes the WebP-only rule above.
- **Reason:** accept both formats already supported for user profile photos while keeping each object's key extension and stored content type aligned.

## Table tennis: manual serve, timed smash, spin, ball height and rally (project owner approved 12/12/2026)

- **Original:** the casual table tennis of #319–#321 serves automatically after one second, returns the ball at one speed, and has no ball height.
- **Decided** (#329, written by BienKieu1411 and built by Bảo; the project owner approved it on #332, 12/12/2026): the server serves with `table_tennis:swing` or after 5 seconds with `spin = 0`; a swing opens a 240 ms window with a 350 ms cooldown; a covered ball is always returned, a swing in the sweet spot (`|offset| <= 0.75`) smashes 38% faster (at most 124 units per tick) on a lower arc, the edge adds 15%; spin curves the ball by 2.8 per tick and a sideline multiplies it by -0.5; the ball has a height `z` with one bounce on the opponent's half (62% restitution) reported in `lastBounce`; `rally` counts returns and raises the speed by 2 per return up to 94. `TableTennisMatch` gains `ball.z`, `ball.spin`, `rally`, `lastShot`, `lastBounce` and `swingSeq` per player. Because #354 brought the earlier table-tennis contract to `main` at v4, this change in serve behavior and the required match fields bump `PROTOCOL_VERSION` to 5 under spec/04 §14.
- **Gravity, different from the issue (also approved 12/12/2026):** #329 gives a constant `GRAVITY = 14` per tick and a peak height of about 180. Those two numbers cannot both hold, because a shot flies 13 to 35 ticks and a gravity of 14 would lift the ball to more than 1,000 units. Each shot therefore takes the gravity that gives its apex (150 for a normal shot, 70 for a smash) over its flight time, so the arc always clears the net, lands once on the opponent's half, and stays under 180.
- **Web (#330, approved by the project owner on 12/12/2026 and built in #334):** Space, Up or W swing (a held Left/Right adds a spin of ±0.6); on touch a flick up of 24 px within 180 ms swings with spin = sideways distance / 80, a tap serves, and touch devices get a 44 px swing button; the ball is lifted by up to 22 px with its height, over a shadow on the table; a ring marks each bounce; a chip shows the rally from 3 returns. The ±0.6 key spin is not in the issue.
- **Reason:** the game feels flat with a single speed and an automatic serve; timing and spin give it depth without punishing new players (a missed timing still returns the ball).

## Document cabinet: a permission action for restore (project owner approved 12/12/2026)

- **Original:** §4.9 of `02-domain.md` says Owner/Admin can restore a soft-deleted file within 30 days, and `05-api.md` gives `restoreFile` and `listSpaceFiles?deleted=true` to owner/admin. The permission table, whose action codes must match `PERMISSION_ACTIONS`, has no action for it.
- **Decision** (proposed by Bảo in #316, approved by nhhoang4075 on 12/12/2026): add `file.restore` (Owner ✅, Admin ✅, Member ❌, Guest ❌) to the table and to `PERMISSION_ACTIONS`; `restoreFile` and the trash list check it.
- **Reason:** the rule is already in §4.9; only the table row is missing. Reusing `file.hide` would give the same people but a name that says something else, and the two could drift apart later.

## Document cabinet: the worker purges expired files (job requested in the #316 review; project owner approved the files writer exception 12/12/2026)

- **Original:** `06-data.md` §6 says a worker job deletes the object and the row of files soft-deleted more than 30 days ago and of uploads left without `completed_at` for more than 24 hours, while §2 and `03-architecture.md` §5 named only api as the writer of `files`.
- **Changed to:** the #316 review asked for that job in `apps/worker/src/jobs/`. The worker is a second writer of `files` for that delete only, through `packages/services/src/files/file-cleanup.ts`, listed with the other exceptions in 06 §3 and 03 §5.
- **Who decided:** Job requested in the #316 review; the project owner approved the files writer exception on 12/12/2026.
- **Reason:** without the job, expired rows count against the space quota forever and their objects stay in R2.
## Recorder: contract for F-MED-11 (project owner approved 12/12/2026)

- **Original:** the spec had only the recorder's rules (`02-domain.md` §3, §4.12, the `recorder.start` row), the `Recorder` port in `03-architecture.md`, the R2 key in `06-data.md` §6 and the LiveKit webhook in `05-api.md`. There was no message, table, endpoint or BusEvent for it.
- **Decided** (project owner on #103, 12/12/2026, from Bảo's proposal):
  - **Realtime** (04 §6, §8, §11a): `recorder:request`, `recorder:consent`, `recorder:stop`, `recorder:consent_requested`, `recorder:state`; `zone:blocked.reason` gains `recording`; `space:snapshot` gains optional `recorders`. No `PROTOCOL_VERSION` bump: these are new messages and an optional field, and the new block reason is only sent by a world that also sends the new messages.
  - **Table:** `recordings`. world writes it; api sets only `deleted_at` and publishes `recording.egress_ended`; worker deletes expired rows.
  - **REST:** list and download for every member; `DELETE` for Owner/Admin.
  - **BusEvents:** `recording.started`, `recording.stopped`, `recording.egress_ended`.
  - **Port:** `Recorder` (`startZoneRecording`, `stop`).
  - **Rules:** everyone in the zone agrees within 60 seconds; one refusal cancels; a newcomer must agree or stays outside; a 12-hour cap; the whole zone room is recorded (cameras, microphones and screen shares); kept 30 days.
- **Economy left out:** the fund check (≥ 50 Xu) and the 50 Xu per hour started (§3) are not built yet, with no TODO and no placeholder events. The numbers and the charging path are decided when the fund exists.
- **Reason:** contract first, so world, api, worker and web can be built one PR at a time against the same names.

## Recorder: 2-hour cap (project owner decided 13/12/2026)

- **Original:** 12 hours (`spec/04-realtime.md` §11a), approved on #103 on 12/12/2026.
- **Decided:** 2 hours.
- **Who:** project owner in the chat, 13/12/2026.
- **Reason:** LiveKit Cloud limits an egress output file to 3 hours by default (#340); 2 hours leaves margin and keeps one MP4 per recording.

## Recorder provider limit (project owner nhhoang4075 decided 13/12/2026)

- **Original:** the egress outcomes were only `complete` and `failed`, and the end reasons had no value for an early stop by LiveKit. A recording that LiveKit ended with `LIMIT_REACHED` could only be reported as failed, so a playable file would be lost.
- **Decided:** when LiveKit ends a recording early with `LIMIT_REACHED` and the MP4 is playable, it stays a normal `ready` recording that members can view and download for 30 days; REC turns off and the client says it stopped because the provider limit was reached. `limit_reached` is added to `EGRESS_OUTCOMES` (api to World) and to `RECORDING_END_REASONS` (`recording.stopped`, `recorder:state`, `recordings.end_reason`, migration `0033_recording_limit_reached`). The two-hour stop by World keeps `time_limit`, and the 0 to 7,200,000 ms duration check is unchanged.
- **Who:** project owner on #340, 13/12/2026 ([comment](https://github.com/nhhoang4075/xom/issues/340#issuecomment-7669747073)).
- **Reason:** LiveKit Cloud's default file limit is 3 hours, above the 2-hour cap, but if it still stops early the file is usable and should not be hidden.
- **Pending owner approval:** how to keep a successful file that runs slightly past 2 hours because of stop latency (proposal in #397).

## Side panel: one width for every panel (project owner decided 13/12/2026)

- **Original:** `spec/10-ui.md` side panel width 360, 480 for documents and shop; code used 360 (320 between 1024 and 1279) and 480 for the document cabinet.
- **Decided:** one width, between the two, for chat, people and document cabinet (and later panels): 420; 360 between 1024 and 1279.
- **Who:** project owner in the ui chat, 13/12/2026 ("Chọn 1 width chung ở mức giữa cho cả 3 loại tab người, tin nhắn, tài liệu đi").
- **Reason:** panels of different widths looked uneven when switching tabs and next to the whiteboard overlay; 420 is the implementer's pick of "in between".

## Document cabinet: the meeting room A bookshelf opens it, and the room shelf is removed (project owner decided 13/12/2026)

- **Original:** the bookshelf of meeting room A in `team_office` was a `press` item with `ItemFunction` `shelf` (decided 08/12/2026, "Interact key E and press interactions"), whose action was a later feature (the web showed "tính năng này sẽ có sau"). Each zone could buy a document shelf (`Shelf`, kệ tài liệu) with the xóm fund (150 Xu, upgrades 300 and 600 Xu) holding that zone's own files (F-FIL-02, F-FIL-03, F-FIL-06), separate from the xóm's document cabinet.
- **Decided:** the bookshelf of meeting room A is a way into the xóm's document cabinet: its `press` item has `ItemFunction` `cabinet`, its hint reads "Tủ tài liệu" and pressing E opens the Tủ tài liệu panel, the same one the dock opens. There is no room shelf at all, neither now nor as a later purchase: F-FIL-02, F-FIL-03 and F-FIL-06 are removed, every file belongs to the cabinet, and the `shelf` item, its upgrades, its sprite states, file pins and the shelf summary on entering a zone are removed from the spec.
- **Who:** project owner in the ui chat, 13/12/2026. He asked that the bookshelf open the documents instead of being a separate thing ("Tôi muốn đồng bộ cho tủ sách này mở lên chính là mở tài liệu chứ k phải 2 thứ riêng biệt"), approved turning it into the document cabinet, and added "Thay đổi: không làm tủ riêng hay mua riêng gì nữa".
- **Reason:** one place for a xóm's documents is simpler for players than a shared cabinet plus per-room shelves with their own limits and prices.
- **Also decided in the same chat:** the cabinet's capacity is shown as a bar with the "320 MB / 1 GB" text under it (`spec/11-screens.md` S9), asked by the project owner ("dung lượng hiện tại và giới hạn của kho tài liệu hãy làm thành thanh progress"). Item upgrades stay as a mechanism (`item.upgrade`, `POST /space-items/:spaceItemId/upgrades`) with no item using them.
- **Code still to follow:** the shelf exists in code from earlier work (`shelf` in `ITEM_FUNCTIONS` and `packages/core/src/catalog/items.ts`, `shelfUpgradePrice` and `SHELF_CAPACITY` in `rules/purchase.ts`, `files.zone_id` and `files.pinned`, zone checks in `packages/services/src/files`, the shelf summary in `zone:entered`). Removing it is a separate PR; until then that code diverges from the spec.

## Room chip: padlock icon button instead of a switch (project owner decided 13/12/2026)

- **Original:** `spec/10-ui.md` room padlock: the room chip has a padlock icon and a switch.
- **Decided:** no switch; one padlock icon button, muted open padlock when unlocked and `lock`-coloured closed padlock when locked, click toggles.
- **Who:** project owner in the ui chat, 13/12/2026 ("Nút khoá này bỏ switch, đổi thành dùng icon khoá và không khoá với 2 màu khác nhau, click vào icon thôi").
- **Reason:** the switch next to a padlock icon repeated the same state twice.
- **Also decided (13/12/2026):** the lock toast is only "Đã khoá <room>"; the sentence "Người ngoài cần xin vào" is dropped (owner: "bỏ 'Người ngoài cần...'").

## Focus ring only for keyboard users (project owner decided 13/12/2026)

- **Original:** `spec/10-ui.md`: focus always clearly visible, double ring.
- **Decided:** the focus ring and the input outer ring are hidden after a mouse or touch interaction (`html[data-input="pointer"]`) and shown again after Tab or arrow keys (`data-input="keyboard"`). Inputs still change their border to the accent colour.
- **Who:** project owner in the ui chat, 13/12/2026 ("Hiện tại trên toàn app khi bấm tôi thấy đôi khi có ring màu xanh, tôi không thích kiểu đấy" then "ring xanh thì đồng ý đề xuất của bạn").
- **Reason:** blue rings after a click look noisy; keyboard users keep a visible focus.

## Video tile speaking indicator (project owner decided 13/12/2026)

- **Original:** `spec/10-ui.md` video tile: speaking = 2 px `speaking` border.
- **Decided:** 3-bar sound wave next to the name (always) plus a pulsing halo around the round photo (camera off); same for every person including yourself; reduced motion shows them static.
- **Who:** project owner in the ui chat, 13/12/2026 ("1 và 3 xem", then "ok làm đi, tôi thấy indicator này dùng chung cho tất cả mng luôn").
- **Reason:** a green border looks like a focus ring, which the owner dislikes; the new indicator is more distinctive.

## Minimap click-to-walk (project owner decided 13/12/2026)

- **Original:** `spec/10-ui.md` Minimap: view frame, dots, buttons + / −; clicking did nothing.
- **Decided:** a click or tap on the Minimap walks the avatar to the nearest reachable point using the existing `GoTo` path and the same collision, elevation, door and zone-access rules; it never teleports. Keyboard activation walks to the centre. The zoom buttons never pick a destination. Held movement keys interrupt the walk.
- **Who:** project owner in the pr-review chat, 13/12/2026 ("sửa nhanh rồi merge", answering whether the Minimap should walk the avatar to the clicked point, issue #310).
- **Reason:** choosing a distant destination on the map is faster than walking by hand; the server keeps authority over movement.

## Push-only delivery and expired subscription cleanup (project owner approved 12/12/2026)

- **Original:** `notification.created` represented both in-app and push delivery, while `api` was the only writer of `push_subscriptions`.
- **Changed to:** when Push is enabled and in-app notifications are disabled, worker may publish the named BusEvent `notification.push_requested`; when in-app is enabled, `notification.created` remains the signal, including when Push is also enabled. `pushDeliveryId` stays stable across retries and becomes the browser notification id, so at-least-once delivery is collapsed by the service worker without a delivery table. The payload carries `kind` and `data`, including real `focusSessionId` and `checkId` values when a focus check is sent. Worker may DELETE a `push_subscriptions` row only after Web Push returns 404 or 410, through `deleteExpiredPushSubscription` in `packages/services`; worker cannot insert or update rows and api remains the only other writer.
- **Reason:** users who disable in-app notifications can still receive enabled push notifications, retries remain safe for browser display, and expired endpoints are removed without expanding worker ownership of the table.

## Avatar waiting for its look: not drawn instead of a grey figure (project owner decided 13/12/2026)

- **Original:** `spec/13-avatar.md` composition queue: while a Look waits, show the grey default figure.
- **Decided:** a waiting avatar is not drawn (its name tag stays) and fades in over 160 ms once baked; the grey figure stays only for a look that cannot be baked (missing sheet).
- **Who:** project owner in the ui chat, 13/12/2026 ("Tôi đồng ý với 3 đề xuất của bạn về nhân vật").
- **Reason:** the grey figure flashed on every page load and its size differed from the real avatar.

## Video meeting: icon-only view switch, share tiles in the grid, share mode names (project owner decided 13/12/2026)

- **Original:** `spec/11-screens.md` S11b: text switch "Lưới | Tâm điểm"; screen share modes "Văn bản sắc nét / Video mượt"; the grid showed cameras only.
- **Decided:** the view switch uses icons (names kept as accessible labels); the modes are "Ưu tiên độ nét" / "Ưu tiên độ mượt" with icons, also in device settings; screen shares, including your own, are tiles in the grid and the spotlight; a long share name is cut with an ellipsis instead of stretching the tile.
- **Who:** project owner in the ui chat, 13/12/2026.
- **Reason:** shorter chrome, clearer mode names, and the share was invisible in the grid and for the person sharing.

## Other people's chat bubbles: white with a hairline border (project owner decided 13/12/2026)

- **Original:** `spec/10-ui.md` chat bubbles: others left-aligned on `surface-hover`.
- **Decided:** others' bubbles use `surface` with a 1 px `border` (your own stay on `accent-soft`). `surface-hover` and `surface-pressed` are also one step darker so hovered rows no longer blend into the panel.
- **Who:** project owner in the ui chat, 13/12/2026 ("giữ bubble trắng").
- **Reason:** `surface-hover` looked almost the same as the tab background.

## Emotes above avatars (project owner nhhoang4075, 13/12/2026)

- The previous choice was “six keys, system emoji” with `raise_hand` and `clap`. The original contract allowed a burst of three emotes in three seconds.
- [Owner decision on #373](https://github.com/nhhoang4075/xom/issues/373#issuecomment-7670154914) — use `wave`, `heart`, `laugh`, `thumbs_up`, `thumbs_down`, `party` in shortcut order. Microsoft Fluent Emoji 3D images look better and give the picker and avatar the same appearance across devices.
- Keep F-WLD-12 at one send per person per second. World rejects unknown keys with `validation_failed`. Custom sets still wait for F-GAM-01.

## Coffee radio stands on the pantry round table (project owner decided 13/12/2026)

- **Original:** `spec/12-world.md` built-in items: coffee corner `radio` at tile (11,28), ground elevation (`#365`).
- **Decided:** the radio is at tile (4,27) on the round table of the coffee corner, still ground elevation for the sim. Existing spaces are moved by migration `0028` (only a radio still at (11,28)). The art is the cassette boombox with a looping 8-frame music animation while it plays (option A of the design review).
- **Who:** project owner in the ui chat, 13/12/2026 ("Chọn A, làm đi, rồi đặt radio lên cái bàn ở pantry").
- **Reason:** the radio had no picture and stood on the bare floor; on the table it reads as part of the coffee corner.

## Coffee radio home tile is the table tile (project owner decided 14/12/2026)

- **Original:** the radio is at tile (4,27) (the floor tile below the round table) and the sprite is drawn lifted 42 px to look like it stands on the table.
- **Decided:** the radio is at tile (4,26), the tile of the round table itself, with a 10 px lift. Existing spaces are moved by migration `0032` (only a built-in radio still at (4,27)).
- **Who:** project owner in the ui chat, 14/12/2026 ("sao k đặt nó trên ô đúng của cái mặt bàn? mà lại đặt nó dưới đất? cái đấy mới là cái cần sửa").
- **Reason:** the stored tile should be where the radio visibly is; a large hidden lift on the wrong tile made the drawing page and the game disagree.

## Coffee radio volume is the same across the zone (project owner decided 13/12/2026)

- **Original:** `spec/01-product.md` F-GAM-10: synchronised background music, louder when standing close (gain fell linearly to 0 at 8 tiles).
- **Decided:** everyone inside the coffee zone hears the radio at the same volume (source × master × radio device volume); outside the zone it is silent. The dashed reach ring and the placeholder icon are removed, the radio picture is the sprite. Toggling still needs the ground and two tiles.
- **Who:** project owner in the ui chat, 13/12/2026 ("chuyển radio về việc cho cả phòng nghe thấy như nhau đi").
- **Reason:** a far corner of the same room heard nothing, which read as broken.

## Table tennis feedback, practice and spectators (13/12/2026)

- **Original:** Only the two seated players received match state. The game had no separate practice or spectator view. The follow-up proposed moving the camera behind the paddle and measuring fixed latency targets under load.
- **Who:** Project owner nhhoang4075 [decided on #430](https://github.com/nhhoang4075/xom/issues/430#issuecomment-7675593773) on 13/12/2026.
- **Decided:** Keep the top-down view, 1v1, first to seven, current serve and rematch rules. Give immediate local aim and swing feedback while World retains authority. Offer a skippable guide and isolated practice using the existing core rules without taking a seat. World checks membership and allows up to eight spectators from the same space per table. Ignore all spectator play controls. Verify tick cost with eight spectators in a World test. No production or staging load test is required.
- **Reason:** Improve control and let members learn or watch without disrupting a match, granting play permissions or changing the rules. Local feedback avoids waiting for the next World tick, and a bounded audience makes the cost of sending updates testable.
- **Review (13/12/2026):** The first draft omitted player names. Project owner nhhoang4075 [approved the watch lifecycle and rate limit and requested display names on #432](https://github.com/nhhoang4075/xom/pull/432#issuecomment-7675925644) because members already see each other on the same space map. Include both players’ display names in spectator snapshots and keep user IDs and rematch votes private.

## Private xóm radio playlists (project owner approved 13/12/2026, #322)

- **Original:** the built-in radio only plays the bundled `coffee_lofi` track; xóm members cannot add tracks.
- **Decided:** Owners and Admins can upload, rename the title at upload, reorder and soft-delete their xóm's tracks. Members of that xóm can listen. The bundled track stays first and cannot be deleted or reordered. Store uploads in private R2 and in a separate `radio_tracks` table, outside the cabinet quota. Up to 20 uploaded tracks per xóm, 15 MB per file, 10 upload requests per hour per xóm. MP3 and M4A only; server verification and a rights confirmation are required.
- **Owner adjustments:** derive the 10-second to 15-minute duration on the server from MP3 frame metadata or MP4 `mvhd`, not the browser. Private playback URLs last one hour so byte-range reads do not expire mid-track. The upload URL lasts five minutes. Preserve the current track and playhead across edits where possible; deleting the current track advances to its successor.
- **Who:** [Hoàng's approval on #322](https://github.com/nhhoang4075/xom/issues/322#issuecomment-7674927793).
- **Reason:** keep per-xóm playlists private and synchronized, and prevent incorrect client durations and expired playback URLs from breaking shared playback.

## Radio playlist positions are unique per xóm (project owner decided 13/12/2026, #428)

- **Original:** `radio_tracks.position` 1 to 20 had no uniqueness rule, so two active tracks of one xóm could share a place in the RadioPlaylist.
- **Decided:** `UNIQUE (space_id, position) DEFERRABLE INITIALLY DEFERRED`. Only verified tracks that are not deleted have a `position`; a pending track has none and a soft delete clears it. The api reorders all positions of a xóm inside one transaction, and uniqueness is checked at commit.
- **Who:** project owner nhhoang4075, 13/12/2026: requested the unique order in the #428 review, then chose the deferred constraint over api-only numbering in the project chat ("ok").
- **Reason:** PostgreSQL checks a plain unique index row by row, so swapping two tracks fails and the 1 to 20 check leaves no free temporary value. A deferred constraint keeps the order correct in the database while still allowing swaps.

## Premium radio discs (project owner approved 13/12/2026)

- **Original:** the xóm fund could only pay for items, recorder fees and construction projects. The radio plays the bundled track and Owner/Admin uploads (#322); nothing on the radio is sold.
- **Decided:** add F-ECO-10. A curated premium catalog with a separate preview of up to 20 seconds. A current Owner/Admin buys a disc with the xóm fund under the 500 Xu direct-purchase ceiling, and the xóm owns it. The same disc never charges the same xóm twice. Ordinary uploads and the bundled track stay free. Catalog entries and prices are not approved by this decision; keep sales empty until assets and music rights are verified.
- **Who:** project owner nhhoang4075, 13/12/2026, on #429 (confirmed in the project chat: "Tôi đồng ý 429 mà").
- **Reason:** shared ownership matches the shared radio and avoids charging each listener for the same xóm playback.

## Chat images: space channel first, caption optional (project owner approved 13/12/2026, #433)

- **Original:** `spec/04-realtime.md` §9 let any channel send `fileId`, and `ChatText` required 1 to 2000 characters.
- **Decided:** the first slice of F-CHT-05 attaches only checked images (PNG, JPEG, WebP, GIF) in the `space` channel, and the caption may be empty when an image is attached. `zone` and `dm` attachments return `unavailable` until private storage for them is decided on #434. The image is shown through a short inline URL that does not count as opening the file.
- **Who:** project owner nhhoang4075, 13/12/2026, in the project chat ("ok làm đi") after the #435 review.
- **Reason:** images in the shared channel are useful now; room and DM images need a privacy decision first. An image often needs no words.

## Room-scoped Ping bản đồ (project owner approved 13/12/2026, #401)

- **Original:** map and Minimap selections are movement targets; there is no separate warning marker.
- **Decided:** a separate one-shot mode shows a question mark at a point in the sender's room, for joined occupants only. Display for three seconds, at most one per second per sender. Preserve normal movement and zoom, and omit sound and persistence in this version.
- **Who:** project owner nhhoang4075, 13/12/2026: approved the design in the #421 review and chose the UI name "Ping bản đồ" in the project chat ("Làm, dùng Ping bản đồ").
- **Reason:** warn nearby people without starting a walk, targeting a person, or exposing activity outside the room.

## Private images follow Room and DM messages (project owner decided 14/12/2026, #434)

- **Original:** checked images worked only in the Xóm channel and used the cabinet. Room and DM attachments were unavailable.
- **Decided:** verified private R2 images do not enter the cabinet or open counters. Bind each to one accepted message and its send-time audience. Recheck current read authorization for every five-minute inline URL. Room retention is 180 days, DM retention ends when either account is deleted, and message deletion stops new URLs immediately and purges the object after 30 days.
- **Who:** [Nguyễn Huy Hoàng on #434](https://github.com/nhhoang4075/xom/issues/434#issuecomment-7677000157).
- **Reason:** keep private images within the intended message audience instead of exposing them as xóm-wide documents.

## 14/12/2026 — Shared Radio controls (F-GAM-10)

The project owner approved the reviewed Radio panel and requested end-to-end implementation. The original station looped the entire playlist and interaction toggled it immediately. Interaction now opens Radio. Members within reach may toggle, advance and choose repeat mode. Seeking changes the playhead for everyone, so only Owner/Admin may seek, committing once on release. World owns the timeline to keep listeners and reconnects aligned.


## Initial focus in panels and dialogs (project owner, 14/12/2026)

Focusing the first icon button when opening a surface could open its tooltip and consume the first Escape. The owner requested a shared fix. Focus the container when the initial target would open a tooltip. Keep first-field focus, safe confirmation actions and explicit keyboard navigation. Escape dismisses the top layer and closing Radio restores map focus so E works while standing still.
## Xóm administration: Overview and Xóm tabs merged (project owner decided 14/12/2026)

- **Original:** S14 had separate Tổng quan (statistics) and Xóm (settings) tabs.
- **Decided:** one tab named "Xóm" that shows the overview (member count, founding date and later the statistics) above the settings form. The URL without `tab` opens it.
- **Who:** project owner nhhoang4075, 14/12/2026: "Tổng quan và \"Xóm\" có ít thứ vậy? Gộp chung đi".
- **Reason:** each tab held too little content to justify a separate page.

## Map ping also works in the lobby (project owner decided 14/12/2026)

- **Original:** a map ping needed a room; in the lobby the dock button was disabled and World answered `not_in_zone`.
- **Decided:** a sender standing in the lobby may ping a point outside every room. `map_ping:shown.zoneId` is `null` and World sends it to joined avatars standing in the lobby. Limits are unchanged (one per second per user, three seconds on screen, no storage, no cross-room fan-out). The marker is now a pixel exclamation mark.
- **Who:** project owner nhhoang4075, 14/12/2026: "hiện tại ở sảnh k ping được, tôi muốn ping được cả ở sảnh".
- **Reason:** people in the shared lobby need to point at a spot the same way people in a room do.

## Map ping plays a short sound (project owner decided 14/12/2026)

- **Original:** the first version of the map ping had no sound.
- **Decided:** when a ping appears (own or others', in the room or lobby) the client plays a short two-note chime (sine notes at 784 Hz then 1175 Hz, 90 ms apart, fading in under half a second) generated in the browser, at low volume, once per ping. No audio asset.
- **Who:** project owner nhh4075, 14/12/2026: "tôi muốn có âm thanh".
- **Reason:** a silent ping is easy to miss while looking elsewhere.

## Sound effects volume setting (project owner decided 14/12/2026)

- **Original:** spec/02 §6 listed "effects volume 0-100, default 60" as a device setting to add when sound effects were built; there was no way to turn the map ping sound off.
- **Decided:** add `effectsVolume` (0-100, default 60, 0 is off) to `DeviceSettings` with a slider "Âm lượng hiệu ứng" in the device settings page and dialog. The map ping sound scales with it. This closes the earlier TODO about a sound-off setting.
- **Who:** project owner nhh4075, 14/12/2026: "thêm công tắc tắt âm thanh trong cài đặt".
- **Reason:** every sound cue must be switchable off (spec/10 §8); one slider matches the existing spec row and also sets the loudness.

## Map ping shortcut: G key (project owner decided 14/12/2026)

- **Original:** the map ping was only started from the dock button (one-shot mode) and then a click or tap.
- **Decided:** pressing G while the map has focus pings the tile under the pointer straight away, without arming the mode. It sends the same `map_ping:send`, so rate limit and room rules are unchanged. With no pointer over the map (touch, pointer outside) it does nothing.
- **Who:** project owner nhh4075, 14/12/2026: "bấm phím G sẽ ping ở vị trí con trỏ".
- **Reason:** faster than arming the mode and clicking.

## Direct Radio track selection (14/12/2026)

The project owner requested clicking a specific track to play it. Previously listeners had to advance sequentially. Use the same nearby member permissions as next, preserve repeat mode and let World start the selected track. Selecting the playing track leaves the playhead unchanged so a member cannot use selection to seek.

## Fund votes pass on the ballots cast (project owner decided 14/12/2026)

- **Original** (`02-domain.md` §3.9, F-ECO-05): a vote passed only when yes votes reached more than half of the whole eligible list fixed at opening (`⌊eligible/2⌋ + 1`), within 72 hours. Members who never voted counted as a no, so a large xóm with many inactive members could never buy an item above 500 Xu or start a construction project. `11-screens.md` L6 also said 48 hours while §3.9 said 72.
- **Changed to**: a vote passes at once when more than half of the list agree (unchanged), or at the 72-hour deadline when yes votes are more than no votes and at least `min(3, ⌊eligible/2⌋ + 1)` (3, fewer only for lists under 4 people). Members who did not vote do not count. The proposer's own ballot counts as yes and can be changed. It is rejected early once even every remaining yes could not pass it, and at the deadline when no ≥ yes (with at least one no); with too few yes it expires. L6 uses 72 hours. `Vote` gains `minYes`; `needed` stays the early-pass number, stored as `votes.required_yes` (no schema change).
- **Who:** project owner nhhoang4075, 14/12/2026: "Mục tiêu là thúc đẩy sự hợp tác vui vẻ, không đặt nặng tính khắt khe. Xử lý cái bỏ phiếu", then chose option 1 (majority of ballots cast, at least 3 yes) over "silence means yes" and "count only recently active members".
- **Reason:** the goal is friendly cooperation, not strict control. Counting only ballots cast keeps a busy xóm able to decide, and the minimum of 3 yes stops one or two people from spending a big part of the fund alone.
- **Cost:** in a large quiet xóm a purchase usually waits the full 72 hours. A small active group can decide for an inactive majority; the fund ledger stays public and every member is notified when a vote opens.

## Wearables: prices and the personal purchase flow, F-ECO-07 (project owner approved 13/12/2026)

- **Original:** `spec/13-avatar.md` §6–§7: every wearable costs 0 until the project owner sets prices; buy once, use every colour variant (proposed). `spec/01-product.md` §4.15 lists F-ECO-07 under "Later".
- **Decided** (project owner on #357, 13/12/2026: "Tôi làm mà hình cửa hàng, đồng ý với các đề xuất"):
  1. F-ECO-07 is phase D, after phase C.
  2. Bodies are always free; a starter set of 4 outfits and 8 hair styles is free; every other style costs 30 to 150 Xu. Per-style prices are in `packages/core/src/catalog/wearables.ts` and `13-avatar.md` §7.
  3. One purchase of a style unlocks every colour variant of it.
  4. Someone whose stored look already wears a style that becomes paid is granted that style by a migration (`user_items` with no ledger entry).
  5. No refunds, no resale, personal Xu only (never the xóm fund), no level requirement; a retired style stays wearable by its owners and is no longer sold.
  6. The project owner builds the shop screens (S19 shop and collection tabs, #361; the in-xóm shop tab, #362).
- **Who:** project owner, relayed on #357 on 13/12/2026.
- **Reason:** a starter set keeps the onboarding look free, and the price range fits the focus reward of about 12 Xu per hour.

## Multiple images per chat message (project owner approved 14/12/2026)

- **Original:** one image per chat message.
- **Decided:** a chat message may carry up to five images. Space messages use an ordered `fileIds` list; Room and DM messages use an ordered `chatImageIds` list. A message cannot mix the two lists.
- **Who:** project owner nhhoang4075, 14/12/2026 ("I agree to support multiple image attachments (up to five).").
- **Reason:** the project owner approved sending up to five images in one chat message.

## Wearable shop screen S19 (project owner nhhoang4075 approved 13/12/2026)

- **Original:** S19 in `spec/11-screens.md` was one line (tabs Bộ sưu tập and Cửa hàng, try on before buying, balance in the corner, "Mua Mũ len với 80 Xu?"). The design file (`design/screens/33-s17-s20.html`) added a "Mặc thử" button, hint lines under the grids ("Mặc thử trên nhân vật ở bên trái trước khi mua.", "Đồ bạn đã mua hoặc nhận từ cấp xóm.") and a two-sentence confirmation text.
- **Decided:** the tab split, try-on, buy action and confirmation in the S19 table. Tab Diện mạo shows free plus owned styles; Bộ sưu tập shows owned paid styles, retired ones included; Cửa hàng shows paid styles not owned. Picking a shop choice is the try-on, so there is no "Mặc thử" button. While the preview wears an unowned style, the buy button takes the place of "Lưu diện mạo" (no disabled save button next to it). The confirmation reads "Còn {n} Xu. Không hoàn lại.". No hint lines; no wearable comes from the xóm level, so "nhận từ cấp xóm" was wrong under F-ECO-07.
- **Who:** project owner in the chat, 13/12/2026: "3 điểm trên tôi đồng ý" (tab split, try-on with saving disabled, confirmation with no refund and "Thiếu {n} Xu"), then on the Bộ sưu tập hint line: "Hạn chế các label dài dòng, giải thích k cần thiết", then "Làm đi nhé".
- **Also decided (14/12/2026):** the owner asked why three buttons showed at once (Hoàn tác, a disabled "Lưu diện mạo", "Thiếu 80 Xu") and then said "ok làm đi" to dropping the disabled save button; the first version of this entry kept it next to the buy button. "Hoàn tác" keeps its name.
- **Also decided (14/12/2026):** the confirmation title drops the item name and reads "Bạn đồng ý bỏ ra {giá} Xu?" (owner, seeing "Mua Trang phục 14 với 80 Xu?": "bỏ cái tên khỏi text trên đi", then "Bạn đồng ý bỏ ra ... Xu để mua món đồ này?", then "Bạn đồng ý bỏ ra 80 Xu?"); the preview already shows which style is being bought.
- **Reason:** the screen follows the F-ECO-07 decisions on #357 (one purchase unlocks every colour, no refund, personal Xu only, granted styles for current wearers) with as little text as possible.

## Built-in recorder for meeting room B (project owner nhhoang4075 decided 13/12/2026)

- **Original:** the `team_office` map already drew a camera in meeting room B, but the catalog treated the `recorder` as a level 2 purchase for 600 Xu, so creating a xóm left the camera without a device and nobody could record.
- **Decided:** the recorder of meeting room B is a built-in item of the `team_office` template, like the document cabinet and the whiteboard: free, from level 1, `templateObjectKey` `meeting-b-recorder` at tile (16, 5). New xóm get it when they are created; existing xóm get it through migration `0038_backfill_meeting_b_recorder`, not by an admin placing it. It is not for sale and `removable: false` (it belongs to the room, like the cabinet). Spec 02 §3.8 and 12 §4.5 are updated, and 11 L6 no longer uses it as the example of a purchase over 500 Xu.
- **Who:** project owner on #340, 13/12/2026 ([comment](https://github.com/nhhoang4075/xom/issues/340#issuecomment-7669747073)).
- **Reason:** gives the drawn camera a real device in every `team_office` xóm. Buying recorders with the fund and the recording fee (the proposed 50 Xu per hour, unchanged) wait for the economy work.

## World recording consent and recovery (13/12/2026)

- **Original:** Spec 04 §11a covered unanimous consent, normal stops and provider limits. It left the timing of new arrivals, conflicting commands, event eligibility, unexpected provider reports, restarts and unsuccessful stops unclear.
- **Who:** Project owner nhhoang4075 [approved](https://github.com/nhhoang4075/xom/issues/340#issuecomment-7674977293) all eight [cases proposed by baocode2](https://github.com/nhhoang4075/xom/issues/340#issuecomment-7671030133) on 13/12/2026 for #413.
- **Reason:** Keep everyone in the zone covered by consent, distinguish provider failure from a normal finish and make interrupted recordings traceable during recovery.
- **Decided:**
  1. While the row is `recording`, log and ignore LiveKit `complete`. Leave the recording state unchanged.
  2. LiveKit `failed` during REC ends the recording with reason `failed`.
  3. A newcomer blocked during REC has 60 seconds to answer. Reject late replies.
  4. Anyone entering during the pending vote must consent by the same deadline as the other occupants.
  5. Return `conflict` for a refusal by an occupant after REC starts or a stop before REC starts.
  6. The host exception applies only to a current, uncancelled, nonrecurring event in that zone. Recurring events await #378.
  7. On startup cancel pending requests and stop active recordings with `emptied`. Only a single World instance can assume all live rows belong to a previous run. Revisit this before scaling so one instance cannot stop another's recordings.
  8. After three failed `Recorder.stop` attempts, still move the recording to `processing`. An MP4 may be incomplete and the egress may still be running. Log the recording ID, egress ID and attempt count for cleanup. Omit raw provider errors and credentials.

## 15/12/2026 — NPC interactions (#459)

The project owner approved taking the local Mây prototype into World so members can share one roaming resident, talk privately, find accessible places, check today's calendar and play table tennis. Do not implement focus sessions or sitting. Replace the prototype account and local JSON with a runtime avatar and isolated durable data. The owner chose daily chat rollover and separate typed, versioned memory across days for match statistics, allowing more kinds without retaining old conversations. The people panel replaces the floating locator. The owner requested availability for all spaces so members on maps without a table can still chat, use directions and check the calendar.

## 15/12/2026 — NPC chat events and reactions

The project owner approved showing a marker in the NPC chat when an action ends, starting with a finished table tennis match, and approved the resident reacting to it with one line. The marker and the reaction live in a new table `npc_events` and in the day's history only; they expire at the next local midnight like turns, do not count as turns and add no long-term memory beyond the existing typed `table_tennis` memory. The reaction is a canned line chosen by who won and by how much, so it needs no AI turn. The history sent to the model carries the marker as a system note so a reply written before the match is not read as a mistake. Other action kinds come later.

The NPC dialog button reads “Chơi bóng bàn” instead of “Rủ chơi bóng bàn”; the project owner asked for the shorter copy on 15/12/2026 (spec/11-screens.md, NPC).

## 15/12/2026 — Direct message alerts

The project owner asked for direct messages to be noticed: a toast when someone writes while that conversation is not open, an unread count per conversation, and a count on the Chat dock button, plus the label “Đã gửi N ảnh” for an image-only last message. Server-side DM read state stays unavailable (`DmThread.unreadCount` is still 0). The unread counts live in the web client for the current page session only, and clear when the conversation is opened. Persistent read state is a later design.

## 15/12/2026 — Offering to watch a table tennis match

The project owner asked that a table with a match in progress shows “Xem trận” instead of “Chơi bóng bàn” in the interact prompt, while joining a match still needs standing at an end of the table. World now sends the additive message `table_tennis:tables_changed` on join and when the set of watchable tables changes. The rematch control also moves from the dialog footer into the court, under the result pill.

## 15/12/2026 — Document cabinet trash: permanent delete, thumbnails and quota note

The project owner asked (nhhoang4075, "Tôi muốn làm cả 3") for three changes to the cabinet trash.

- **Original:** `02-domain.md` §4.9 and `05-api.md` §8 let Owner/Admin restore a soft-deleted file within 30 days and nothing else; the quota keeps counting soft-deleted files until the cleanup job removes them. `GET /files/:fileId/chat-image` refuses deleted files, so the trash showed only icons.
- **Decision:** (1) the trash tells people that trashed files still count toward the quota until they are cleaned after 30 days (a UI note, no contract change); (2) new action `file.purge` (Owner ✅, Admin ✅, Member ❌, Guest ❌) and `DELETE /files/:fileId/permanent`: a file already in the trash can be deleted for good before the 30 days, which removes the object and the row and frees the quota at once; 409 `conflict` when the file is not in the trash; (3) `GET /files/:fileId/chat-image` serves a trashed chat image (within 30 days) to Owner/Admin (`file.restore`) so the trash can show a thumbnail.
- **Reason:** people expect "delete" to free space and want a way to remove sensitive files at once; the trash was hard to scan without thumbnails.

## 15/12/2026 — Master volume

The project owner asked for one master volume that scales every sound, because the disc shop preview had no volume control, and then asked for the call volume to stay its own slider. New `DeviceSettings.masterVolume` (0–100, default 100, localStorage only); `volume` is renamed `meetingVolume` (the owner: it is no longer the general volume); a saved `volume` is read as `meetingVolume`. Effective level = kind × `masterVolume` / 100 for calls, the radio, disc previews and effect sounds. The radio no longer depends on the call volume. The disc shop gets a master slider, and the volume sliders share one look.

## 15/12/2026 — Grace period of a focus session after a disconnection

- **Original:** `spec/04-realtime.md` §2 kept the avatar, zone, focus session and pending request for 30 seconds after an unintentional disconnection, while `spec/02-domain.md` §4.1 waited 2 minutes for a focus session. The two files disagreed about the same case.
- **Decided** (project owner nhhoang4075, 15/12/2026, "2 phút đi"): a focus session waits **2 minutes** for a reconnect, so a page reload or a short network drop does not end it. The avatar, zone and pending request to enter keep the 30 second grace. The code already did this (`FOCUS_DISCONNECT_GRACE_MS` in `packages/core/src/rules/focus.ts`, `GRACE_MS` in `packages/core/src/sim/space/sim-types.ts`).
- **Reason:** a focus session earns Xu, and losing it after a slow reload would punish the user.

## 15/12/2026 — Focus screen: shorter rhythm labels, no xóm settings menu item, no tree in the summary

The project owner reviewed the focus screen on a local stack (#470) and decided three things (nhhoang4075, 15/12/2026: "Tôi đồng ý, nhưng không cần phải tạo PR riêng đâu, làm gộp vào"; "chưa có cây nên bỏ qua cây đi, làm Xu thôi").

- **Original:** the room chip read "Phòng đang theo nhịp 50/10, còn 23 phút" (`01-product.md` F-FOC-03, `02-domain.md` §4.2, `10-ui.md`, `11-screens.md` focus screen and L7); the xóm card menu had "Cài đặt trong xóm này" (`11-screens.md` S18, F-ACC-08); the end of a focus session showed "1 giờ 15 phút · +15 Xu · một cây mới trong vườn" (L7 step 6).
- **Decision:** (1) the room chip reads "Nhịp 50/10 · còn 23 phút" (and "Nghỉ · còn 5 phút" during a break), "Nhịp chung" with 25/5 and 50/10 buttons while no rhythm runs, icon buttons to leave and stop; the dock clock shows `MM:SS` and the word "Nghỉ" only during a break, and the stop button is a square icon with the tooltip "Dừng". (2) The xóm card menu has no "Cài đặt trong xóm này" item: those switches stay in `/settings` tab "Xóm". (3) The end summary shows duration and Xu only ("Phiên tập trung: 1 giờ 15 phút · +15 Xu"); the new tree is added when the garden exists.
- **Reason:** shorter labels fit the HUD, the settings page already offers the same switches, and trees do not exist yet.

## Mentions filter on the notifications page (12/12/2026)

The project owner decided the scope of the Mentions filter on [PR #265](https://github.com/nhhoang4075/xom/pull/265#issuecomment-7648630898). S17 originally named the filters without defining which kinds they included. The proposed Mentions group also included follows, post comments, reactions, thanks and DMs.

Mentions should highlight notifications that address the recipient directly. Include only `mention` (including @all) and `comment_replied`. Keep the existing Events and Xóm groups. The five other kinds remain available under All.

## 21/12/2026 — Focus check-in button reads "Có"

- **Original:** the check-in card "Vẫn đang tập trung chứ?" had the answer button "Vẫn đang" (`10-ui.md` Focus session, `11-screens.md` focus screen and L7).
- **Decided** (project owner nhhoang4075, 21/12/2026, "Sửa thành "Có" thay vì "Vẫn đang" sửa luôn, không cần tách PR nhỏ"): the answer button reads "Có". The question, the Enter key and the push notification action keep working as before; the notification action is renamed the same way.
- **Reason:** "Có" is the natural short answer to "Vẫn đang tập trung chứ?".

## 21/12/2026 — Specialized residents (#485)

The owner approved replacing the single general-purpose resident with An at reception, Mực in the reading area and Mây for entertainment. Scoped tools make responsibilities predictable and prevent an entertainment character from reading schedules. The owner chose confirmed calendar changes, on-demand file extraction with a seven-day cache and DeepSeek via AI Gateway, plus quiz and table tennis with shared game statistics. No document editing, full-text index, word chain, personal reminders or NPC emote actions in this release.

## 21/12/2026 — Recorder: one person can record, refusers leave, real people only, speaker view

- **Original:** the recorder contract of 12/12/2026 (above) asked everyone in the zone to agree within 60 seconds; one refusal or one missing answer cancelled the request (`declined`, `expired`). The video was LiveKit's room composite of cameras, microphones and screen shares. Nothing told a real person from an NPC. The list showed `ready` recordings only, and members could download a recording but not play it in the app.
- **Decided** (project owner nhhoang4075, 21/12/2026, on Bảo's proposal in #482):
  - **Consent** ("Không trả lời là đồng ý", [comment](https://github.com/nhhoang4075/xom/issues/482#issuecomment-7897787236)): when one person in the zone asks to record, the recording goes ahead for everyone. Anyone who refuses is moved just outside the zone and cannot come back in while the recording runs unless they accept. No answer within 60 seconds counts as consent. If the requester leaves the zone, or the zone empties, before the recording starts, the request is cancelled (new end reason `requester_left`; `emptied` as before). A newcomer during a recording is stopped at the door and asked, as before. Who may start and stop, the 2-hour cap and the 30-day retention do not change.
  - **Speaker view, no whiteboard track** ("có thể bỏ bảng trắng đi, nếu cần thì người nói chính share màn hình chính whiteboard đó", "làm custom theo kiểu speaker với cam, mic, share", [comment](https://github.com/nhhoang4075/xom/issues/482#issuecomment-7898823270)): an earlier approval the same morning to put the zone's whiteboard into the video was withdrawn. Egress records the recording layout page `/recording-layout?recordingId=…`: the shared screen fills the main frame when there is one, otherwise the loudest speaker; the other people form a strip of at most 4 cameras with "+N người khác". A board appears only when the main speaker shares a screen showing it.
  - **Real people only** ("nên là cờ người thật chứ không phải cờ NPC"): `Avatar.human` marks a real person; a missing flag counts as not real. Only real people are asked for consent, counted for the zone and shown the REC light.
  - **Watching:** `GET /recordings/:recordingId/playback` gives an inline URL for a player in the "Bản ghi" panel; the list also shows `processing` and `failed` recordings (`Recording.status`). World asks LiveKit for the egress status of rows still `processing` 2 minutes after the stop, so a missed webhook no longer hides a recording.
  - **Who builds what:** Bảo builds the contract, World, adapters and the staging test; the web part is built by the owner's UI session (#483 for the player, the processing rows and the layout page; #484 for the REC badge and the delete button). The owner sees a demo of the interface on a local stack before the web side merges ("tôi muốn xem demo giao diện").
- **Contract:** `recording_end_reason` gains `requester_left` (migration `0041_recording_requester_left`); `declined` and `expired` stay for older rows. `Avatar.human` is optional. `Recording` gains `status` and its `sizeBytes` becomes nullable, a breaking change, so `PROTOCOL_VERSION` becomes 7.
- **Reason:** one refusal or one missed popup cancelled the recording, so a person who wanted to keep the meeting for everyone could not. Moving the refuser out keeps their image and voice out of the video. A speaker view shows what is being presented without a second collab connection inside the egress, and an NPC must not hold up or appear in a recording. A recording that only the webhook could finish disappeared when the webhook was not delivered.

## 23/12/2026 — Recorder: confirm refuser removal before Egress

- **Original:** a refusal moved the person outside the zone and World could start Egress as soon as the remaining occupants answered. The LiveKit participant removal was asynchronous, so Egress could begin before the refuser had left the media room.
- **Decision** (project owner, 23/12/2026: "Ok đồng ý với các bạn đề xuất, cái gì còn thiếu, phải sửa thì bạn làm luôn đi. Để còn merge lên và deploy"): World starts Egress only after LiveKit confirms removal of every decliner from the zone room. The wait is bounded at 10 seconds and uses a named constant. If World cannot confirm every removal in time, it starts no Egress, finishes the recording with the existing reason `failed`, and the requester can try again. No new message, enum value or field.
- **Reason:** keep every decliner's camera, microphone and screen share out of the recording while ensuring an unavailable media removal cannot leave a recording request stuck.

## 21/12/2026 — Recording layout main speaker hold

- **Original:** the main frame switches to the loudest speaker.
- **Decided** (project owner nhhoang4075, 21/12/2026, approved with the speaker view demo): hold the current speaker for 1.5 seconds before switching to a new loudest speaker.
- **Reason:** the frame must not flicker between voices.

## 22/12/2026 — Delegated Radio controls (#485)

The owner approved letting Mây walk to the Radio after a member confirms a specific play, skip or stop request. Requiring the member to stand beside the Radio made delegation redundant. World checks reach using Mây and authorizes the member. Only a successful state change warrants a success message.

## 23/12/2026 — Whiteboard page picker: click the row, "Đang bận"

- **Original:** a pin icon button "Dùng ở bảng này" on each free page, and the name of the board that holds the page.
- **Decided** (project owner nhhoang4075, 23/12/2026: "làm đi, merge sau đó thay \"Bảng trắng\" bằng \"Đang bận\""): clicking the row shows the page on this board and the pin button is removed; the other board's name is replaced by "Đang bận".
- **Reason:** the small pin was an extra step, and every board is named "Bảng trắng", so the name told the reader nothing.
## 23/12/2026 — Social: post photo access, presence audience, public profile tabs

- **Original:** (1) `GET /photos/*key` needs no authorization for profile and space photos, and post photos had no upload or read contract. (2) spec/02 §5 said presence visibility is everyone · friends · nobody with default friends, while the settings table and `PRESENCE_AUDIENCES` were everyone · shared_spaces · nobody with default shared_spaces; the contract had no notion of friends. (3) No endpoint exposed another user's xóms or items.
- **Decided** (project owner nhhoang4075, 23/12/2026: "1B, 2 như đề xuất, 3 công khai"):
  1. **Post photos (option B):** `POST /me/post-photo-uploads` issues the ticket (same WebP/JPEG, 2 MB rule, key `users/{userId}/posts/{uuidv7}`). `GET /photos/*key` for a post key checks `canReadPost` and returns 404 when the viewer may not read the post; a photo not yet attached is readable only by its uploader.
  2. **Presence audience:** `PRESENCE_AUDIENCES` becomes `everyone` · `friends` · `shared_spaces` · `nobody`, default `friends`. Friends are mutual follows; `shared_spaces` keeps meaning people who share a xóm. Users who already hold the stored default `shared_spaces` keep it (a data migration must not change stored values). `GET /me/friends/online` returns friends the viewer may see, with the xóm name only.
  3. **Profile tabs:** `GET /users/:userId/spaces` lists only xóms that are not `private` where the user is a member; `GET /users/:userId/items` is public by default, with no new setting.
- **Contract:** new schemas in `packages/protocol` before code (issues #503, #504, #505); `PROTOCOL_VERSION` bumps if the enum change breaks older clients.
- **Reason:** a members-only post must not leak through a shared photo link (what happens in a xóm stays in the xóm); the home page needs a friends concept the contract lacked; wearables already show on the avatar, so hiding the collection tab adds a setting for no privacy gain.

## 23/12/2026 — Contribution amount on narrow screens (#107)

- **Original:** the "Góp vào quỹ xóm" dialog always picks the amount with a single-row digit wheel, one column per digit of the balance.
- **Decided** (project owner, 23/12/2026: "Hướng 1 ... Đồng ý", on BienKieu1411's proposal in #107): keep the wheel while it fits; when it does not fit, switch to a numeric input with the numeric keypad and keep the suggested amounts. Balance checks and waiting for the server are unchanged.
- **Reason:** with five or more digits the wheel is clipped on 320 px and 390 px screens, and shrinking its columns would break the 44 px touch target of `10-ui.md` §5.

## 24/12/2026 — Profile tab "Xóm" lists public xóms only

- **Original:** `GET /users/:userId/spaces` lists every xóm of the user that is not `private`, so `unlisted` xóms are included (decision of 23/12/2026).
- **Decided** (project owner nhhoang4075, 24/12/2026: "sửa cho đúng rồi merge đi", on the pr-review proposal for #513): list `public` xóms only.
- **Reason:** anyone with the link can enter an `unlisted` xóm, so listing it on a profile, also to visitors who are not signed in, hands that link to everyone.

## 24/12/2026 — Magic link: no RateLimit headers for rules that count by email

- **Original:** every response lists the applied rules in `RateLimit-Policy` and `RateLimit`, including both rules of `POST /auth/email/start`.
- **Decided** (project owner, 24/12/2026: "bịt header RateLimit đi"): leave out every rule that counts by email, so `POST /auth/email/start` sends neither header. `Retry-After` on 429 is unchanged.
- **Reason:** the remaining count of the per-email rule, and of the distinct-email IP rule, tells a caller whether an email asked for a sign-in link in the last hour.

## Grouped reactions on posts and comments (24/12/2026)

The project owner [approved the proposal on #515](https://github.com/nhhoang4075/xom/issues/515#issuecomment-8016782163). The original per-emoji counts and `mine` flags cannot tell the client how many distinct people reacted or whose names to show for F-SOC-04. Keep those fields and add `reactionSummary` with up to two display names and the total number of distinct users per target.

Enforce the reader's access to the target now. The owner deferred two-way block filtering to F-SOC-10 because the user-block data model is still pending (`06-data.md`).

## 24/12/2026 — Reactions use the in-xóm emote set

- **Decided by the project owner (24/12/2026).** Post and comment reactions are the six emotes used inside a xóm, in the same order and with the same images: 👋 ❤️ 😂 👍 👎 🎉.
- **Original:** system emoji for reactions (10-ui).
- **Reason:** one icon set across the feed and the xóm.

## 26/12/2026 — Calendar: shared edits, change signal, event links, single occurrences

Decided by the project owner (26/12/2026: "Ok tôi đồng ý với các đề xuất của bạn", on the pr-review proposals for #519, #540, #542 and #543).

- **Two people editing one event** (#540): the last save wins; no revision check. A conflict dialog is not worth its cost for events a few people edit.
- **Change signal** (#542): `meetup:changed` goes to the whole space and carries no event data; clients reload over REST, which filters by permission. A non-invitee can tell that some event changed, and this is accepted.
- **Event links** (#543): the event view can copy a direct link to the event, and the link opens from chat. Opening it still needs permission to view the event.
- **Repeating events** (#519): editing or cancelling a single occurrence (F-CAL-02) is in scope, with the columns it needs to record the exception.

## 27/12/2026 — Calendar series edits, reminder audience, AI calendar proposals, online friends

Project owner nhhoang4075, 27/12/2026: "merge 5 PR, đồng ý các đề xuất", answering the coordinator's proposals below.

1. **Editing a whole series (F-CAL-02, #519).** Original: `02-domain.md` §4.4 says "the whole series" edits the root, which also rewrites past occurrences and detaches their attendance. Decided: only the occurrences that have not started change; earlier ones keep their title, time, room and attendance.
2. **Reminder audience (F-CAL-04).** Original: `02-domain.md` §4.4 includes invitees who have not answered, while `04-realtime.md` §6 and `01-product.md` list only yes/maybe. Decided: invitees who have not answered are reminded too.
3. **AI calendar proposals (#539, #540).** Decided: an `update` proposal names the fields it intends to change (`changedFields`, text in `04-realtime.md` added by #539), so that confirming it never overwrites other fields with old values.
4. **Online friends (F-SOC-02, #550).** Decided: the name of a `private` xóm is hidden from non-members; a friend connected to several xóms appears once, with the one joined most recently; `away` and `busy` count as online.

## 27/12/2026 — Wearable screen S19 has two tabs

- **Original:** S19 had three tabs: "Diện mạo" (free and owned styles), "Bộ sưu tập" (owned paid styles) and "Cửa hàng", with the balance in the corner.
- **Decided:** two tabs, "Đã sở hữu" (every free or owned style, all layers, retired ones included) and "Cửa hàng". In the in-space shop the balance is not shown, the preview stays in place and only the part below it scrolls. The `/me/look` page keeps its balance chip. The profile tab "Bộ sưu tập" is unchanged.
- **Who:** project owner in the chat, 27/12/2026: "Giao diện này chưa đẹp, dư thừa phần hiển thị xu, phần xem trước giữ cố định khi scroll đi, chỉ scroll phần bên dưới. Phần dưới làm thành 2 tab đơn giản thôi là Đã sở hữu và Cửa hàng".
- **Reason:** "Diện mạo" and "Bộ sưu tập" listed overlapping items, and the balance and preview took the room needed for choosing.
- **Also decided (27/12/2026):** a bought style stays in "Cửa hàng", marked "Đã mua". Owner: "trang phục từ cửa hàng đã mua vẫn hiện ở cửa hàng nhưng thêm phần UI thể hiện đã mua".

## 27/12/2026 — BusEvent for the focus check-in notification

- **Original:** `01-product.md` F-FOC-02 and F-NTF-02 want the check-in answered from a push notification, but `04-realtime.md` §13 had no event through which world, which raises the check-in, could reach worker, which writes notifications and sends push.
- **Decided:** new BusEvent `focus.check_requested {focusSessionId, userId, checkId, deadline}` from world, emitted once per check-in. Worker writes the `focus_check` notification or, with in-app off, emits `notification.push_requested`.
- **Who:** project owner in the chat, 27/12/2026: "đồng ý", to that proposal.
- **Reason:** only worker writes notifications and sends push. **Cost:** one more name in the contract; world and worker both deploy.

## 27/12/2026 — The join request flow (F-ADM-03) is built now

- **Original:** "Scope of the first version" (24/10/2026) moved the request/approval flow to a later version and paused its contract PR (#134); `01-product.md` said "designed separately, not implemented".
- **Decided:** build it now, from the design approved on 24/10/2026 (#124): contract first, then service, API and web. `createJoinRequest` declares its 5 per minute per user as a structured `rateLimit`; the 24-hour wait after a rejection is a service rule. `resolvedBy` of a request the requester cancels is the requester; it is null only for an automatic cancel or a deleted account.
- **Replaces:** `joinPolicy: approval` is accepted by `updateSpace`; the 400 `validation_failed` of "`joinPolicy: approval`" above is removed.
- **Who:** project owner on 27/12/2026 ([comment](https://github.com/nhhoang4075/xom/pull/134#issuecomment-8110784826)); the contract details come from the review of #134 on 30/11/2026.
- **Reason:** the deadline is near and the v1 deferral no longer applies.

## 27/12/2026 — Camera background blur and image (F-MED-04)

- **Original:** F-MED-04 was left for a later version (`01-product.md` §4.15); the image background was listed under "Not yet in the contract" in `02-domain.md` §6.3.
- **Decided:** F-MED-04 is P0 and built now, with both blur and image. The library is `@livekit/track-processors` (MediaPipe based), kept in `packages/adapters` behind the port and loaded only when the effect is turned on. The image is `image:<key>` alongside `backgroundBlur`, added to the contract as `DeviceSettings.backgroundImage`.
- **Who:** project owner nhhoang4075, 27/12/2026 ([comment on #240](https://github.com/nhhoang4075/xom/issues/240)). The later proposal in that issue to write the processing in-house is withdrawn.
- **Implementer's choice:** three built-in images; 24 FPS is measured over 5 seconds after a 2 second start; the switch stays off with "Máy này chưa đủ mạnh cho làm mờ nền" until the page is reloaded.

## 27/12/2026 — Preview of cabinet files (project owner approved)

- **Original:** the cabinet lists, uploads and downloads files; only images from chat open in place.
- **Decided:** pressing a file previews it. Images and PDF use the signed download URL; txt, md, docx, pptx, xlsx and zip show plain text from `GET /files/:fileId/preview`. A preview counts as opening the file.
- **Who:** asked for by BienKieu1411 on 27/12/2026, who chose plain text for Word, Excel and PowerPoint; approved by project owner nhhoang4075 on 27/12/2026.
- **Reason:** reading a document meant downloading it. Text extracted on the server sends no private file to a third party and needs no storage CORS change.

## 27/12/2026 — The shop sells neither the rug nor the radio

- **Original:** `02-domain.md` §7 sold the rug at 40 Xu and the radio at 120 Xu; the 13/12/2026 coffee radio decision kept the price for other placements.
- **Decided:** `rug` is retired and `radio` is not sold. The built-in radio in the coffee corner stays; rugs already bought stay owned.
- **Who:** project owner in the chat, 27/12/2026: "bỏ thảm đi, hiện nó k đặt nó bên dưới đồ khác được, bỏ radio đi".
- **Reason:** other items cannot be placed on top of the rug; the radio is already built in.

## 27/12/2026 — The fund-bought shop tab reads "Đồ vật"

- **Original:** `11-screens.md` named the tab "Đồ trong xóm".
- **Decided:** "Đồ vật".
- **Who:** project owner in the chat, 27/12/2026: "thành \"Đồ vật\"", on a screenshot of the tab.

## 27/12/2026 — Lock signs beside the meeting room doors

- **Original:** `12-world.md` showed a locked zone only with the padlock and the wall behaviour.
- **Decided:** the two meeting rooms also get a LimeZu OPEN/CLSD sign on the wall beside the door, following the lock state. The signs are not items for sale.
- **Who:** project owner in the chat, 27/12/2026: "Đây k phải đồ vật để mua, dùng 2 bảng này vào trên space ở cạnh cửa 2 phòng họp để thể hiện phòng đang khoá hay mở đi".

## 27/12/2026 — Room-limited items, sold recorder, shop catalog from the drawing page

- **Original:** `02-domain.md` §7 listed the recorder as not sold; an item could only be limited to "some zone" (`zoneOnly`). Decorations were the P0 list with bench and sofa; big plant 70 Xu, 1×1.
- **Decided:**
  - Items may name the room kinds they can be placed in; zones declare their kind.
  - The recorder is sold at 750 Xu, meeting rooms only, one per room; the built-in one in meeting room B stays free; no hourly fee yet.
  - New floor decorations: balloons 20, easel 100, Christmas tree 150, snack fridge 200, piano 400, gold statue 500. Big plant 60 Xu, two tiles wide. Potted plant is named "Cây nhỏ", the cat "Mèo".
  - Bench and sofa are no longer sold.
  - Collision shapes and y-sort of floor items come from the owner's drawings.
- **Who:** project owner in the chat, 27/12/2026: "ok, thế bạn đề xuất giá các đồ như nào" (design) and "cây lớn 60, giá tranh 100 Camera lên 750" (prices).
- **Open:** items above 500 Xu need a vote and the vote is not built, so the recorder cannot be bought yet.


## 27/12/2026 — Clock and painting hang at full wall height

- **Original:** `12-world.md` §7.1 gave the wall clock and the painting one tile of wall height, which left them at floor level.
- **Decided:** both take the two-tile wall height and hang in the middle of the wall. No collision: the wall already blocks.
- **Who:** project owner in the chat, 27/12/2026: "Tranh và đồng hồ cho chiếm chiều cao gấp đôi đi để full tường và hiện ở giữa tường thay vì sát đất như hiện tại".

## 27/12/2026 — The note board is two tiles wide

- **Original:** `note_board` took 1×1 tile while its picture is two tiles wide.
- **Decided:** it takes 2×1.
- **Who:** project owner in the chat, 27/12/2026: "Đồ như này thì phải chiếm 2 ô ngang chứ?".

## 27/12/2026 — Boards and projector are no longer sold

- **Original:** `02-domain.md` §7 sold the whiteboard (100), note board (60), hall of fame board (250) and projector (300).
- **Decided:** none of the four is sold. Built-in whiteboards stay and keep working.
- **Who:** project owner in the chat, 27/12/2026: "Bỏ 4 cái này đi" (with a screenshot of the four shop cards).

## 27/12/2026 — Only bought items and the built-in recorder can be edited

- **Original:** `02-domain.md` §2 let Owner and Admin move and store items; the document cabinet and calendar board could be moved but not stored.
- **Decided:** editing covers bought items and the built-in recorder. The radio, cabinet, calendar board and whiteboards cannot be moved or stored. The built-in recorder moves but is not stored, as other built-in items are not.
- **Who:** project owner in the chat, 27/12/2026: "Chỉ cho chỉnh đồ vật mua được + ngoại lệ là cái camera được tặng sẵn. Lưu ý là radio không mua được và cũng k chỉnh được".

## 27/12/2026 — Edit items bar wording and storage panel

- **Original:** `11-screens.md` showed "14/24 ô đặt đồ" on the edit bar.
- **Decided:** the bar shows "Đã sử dụng n/m". The storage is a side panel like the shop.
- **Who:** project owner in the chat, 27/12/2026: "· 4/12 ô đặt đồ thành \"Đã sử dụng .../...\"" and "Có nhiều đồ thì sao? Cái giao diện nhỏ kiểu này chắp và thế?".

## 27/12/2026 — Wall clock price

- **Original:** `02-domain.md` §3.6 priced `wall_clock` at 40 Xu.
- **Decided:** 50 Xu.
- **Who:** project owner in the chat, 27/12/2026: "Đồng hồ treo tường cho lên 50 Xu".

## 27/12/2026 — Voting for items above 500 Xu is built

- **Original:** F-ECO-05 was left for later; `05-api.md` returned 409 `vote_required` above 500 Xu.
- **Decided:** voting is built as `02-domain.md` §3.9 and `11-screens.md` L6 describe.
- **Who:** project owner in the chat, 27/12/2026: "Ok rồi giờ làm cái biểu quyết tôi xem".
- **Filled in while building:** the reason is 1–200 characters; the voters and the reason are stored on `votes`.

## 27/12/2026 — A swing right after a point does not serve

- **Original:** any swing from the server during the serve sent the ball.
- **Decided:** swings in the first 600 ms of a serve are ignored. The length was chosen while building.
- **Who:** project owner in the chat, 27/12/2026: "Hiện tại bóng bàn còn 1 điểm là khi tình huống bóng kết thúc mà lỡ bấm Space lúc đó thì bóng giao bất ngờ luôn".

## 27/12/2026 — The room chip does not show the time left

- **Original:** the room chip read "Nhịp 50/10 · còn 23 phút" and "Nghỉ · còn 5 phút" (see the decision of 15/12/2026).
- **Decided:** the room chip reads "Nhịp 50/10" and "Nghỉ" only. The dock clock still counts down.
- **Who:** project owner in the chat, 27/12/2026: "Bỏ cái "còn... đi".

## 27/12/2026 — Several members talk to a resident at once

- **Original:** a resident stops to talk to one nearby member; anyone else is turned away until that conversation ends or idles out (`02-domain.md`, NPC interactions).
- **Decided:** several nearby members talk at once, each with their own thread, daily quota and quiz. Actions that move the resident still serve one member at a time. While Mây walks to the table, waits or plays table tennis, only the player can talk to it, and inviting Mây ends the other open conversations.
- **Who:** asked for by BienKieu1411; approved by project owner nhhoang4075 on 27/12/2026 ([comment](https://github.com/nhhoang4075/xom/pull/587#issuecomment-8119520068)).
- **Reason:** one open dialog blocked a resident for the whole xóm for up to 90 seconds.

## 27/12/2026 — Profile fields, streak and handle change limit (F-SOC-01)

- **Original:** the spec had no field names for school/workplace, skills, public XP bar, public streak, or handle-change timestamp.
- **Decided** (project owner nhhoang4075, 27/12/2026): add one optional public `affiliation` text field for school/workplace (1–80 characters) and public `skills` (up to 8 items, 1–24 characters each, no duplicates ignoring case), editable through `PATCH /me`. Public `Profile` carries `xpInLevel` and `xpToNextLevel` from the existing `50 · n · (n − 1)` rule, capped at level 99, and `streak: { current, alive }` using the existing today/yesterday/one-missed-day-with-ticket rule. The API reads `streaks`; the worker remains its only writer. Persist `handle_changed_at` on `users`, null until the first post-sign-up handle change. Refuse a change within 30 days of the last one with 429 `rate_limited`, `details.retryAt` and `retryAfterMs`; show the next eligible date in settings. The profile page shows level + XP bar, streak, affiliation and skills; settings edits affiliation and skills.
- **Who:** project owner nhhoang4075, 27/12/2026: "chọn cách 1 cho cả tắt mic và hồ sơ".
- **Reason:** F-SOC-01 lists these public profile fields and the proposed 30-day handle change limit.

## 27/12/2026 — No message button on the profile (S5)

- **Original:** on another person's profile, "Nhắn tin" started a DM through the most recent shared space and was disabled with "Hai bạn chưa chung xóm nào" when none was shared (`11-screens.md` S5, decision of 12/12/2026).
- **Decided** (project owner nhhoang4075, 27/12/2026): remove the "Nhắn tin" button and its hint from the profile. A DM is started only inside a xóm, in the "Trực tiếp" channel. `Profile.sharedSpaces` and the DM send path are unchanged. The profile actions are "Theo dõi" and "Bạn bè".
- **Who:** project owner nhhoang4075, 27/12/2026: "Bỏ luôn nhắn tin bên ngoài này".
- **Reason:** a DM tied to a shared xóm is confusing outside the xóm, and the button was disabled for people who share no xóm.

## 27/12/2026 — Notes open on a built-in note board (F-COL-02)

- **Original:** `12-world.md` §8.1 put a `note_board` in meeting room B, but the drawing of 11/12/2026 made that object a whiteboard, and since 27/12/2026 the shop no longer sells the note board. No xóm had one, so F-COL-02 had no place to open.
- **Decided:** the shared note is built. `team_office` gets one free built-in note board, existing xóms included, and each note board has one Note.
- **Who:** proposed by baocode2; project owner nhhoang4075 on 27/12/2026, "đồng ý cả hai" ([comment](https://github.com/nhhoang4075/xom/pull/612#issuecomment-8122004971)), to these two points:
  1. The board hangs in meeting room B at tile (22, 4), right of the whiteboard.
  2. Any member of the xóm can open the notes of private zones. Notes have no `zone_access` check, because private zones are postponed (decision of 23/10/2026).
- **Existing xóms:** when an item is in the way at tile 22 the migration uses tile 17, then 15. When all three are taken it adds no board, because items must not overlap (review of PR #612).
- **Filled in while building:** the doc name uses the `spaceItemId` of the board; the route state is `?note=:id`; a formatting bar sits above the text; on phones the video column moves to the bottom right corner so that it does not cover the note.

## 27/12/2026 — Space creation template choices

The project owner reduced the S7 picker from four choices to two to remove the classroom row and shared house placeholders. Keep the team office and club house. The template catalog itself is unchanged.

## Signed URL endpoint for post photos

- **Who and when:** project owner, 27/12/2026.
- **Original:** post photos were read only through the 302 redirect of `GET /photos/*key`, fetched by the web app with a bearer token.
- **Changed to:** add `GET /post-photo-urls/*key`, which returns the same signed URL as JSON under the same audience rules. The web app uses it as the image source.
- **Reason:** after the cross-origin redirect the browser sends `Origin: null`, which the storage CORS rule refuses, so post photos did not load in production.

## 27/12/2026 — Realtime path for muting other people (F-MED-12)

- **Original:** `04-realtime.md` had no mute command.
- **Decided** (project owner nhhoang4075, 27/12/2026): add `media:mute_member {userId}` through World and send `media:muted {byUserId}` to the muted person. World authorizes with `member.mute` from the sender's current server role and the target's current zone, then asks the media provider to mute only the target's microphone track in that zone's LiveKit room. The target can turn the microphone on again.
- **Reason:** World owns connections and zone membership; muting is a live room action.
