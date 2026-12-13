# @xom/web

Next.js (batch 1): sign in, create or join a space, see each other move on the map, chat, lock rooms and ask to enter. The map is drawn by `@xom/world-view` (Phaser).

## Run locally

```sh
createdb xom_dev
DATABASE_URL=postgresql://localhost:5432/xom_dev bun run db:migrate
bun run dev        # api :3001 + world :3002 + web :3000
```

`bun run dev` (see `scripts/dev.ts`) sets `APP_ENV=dev`, `IDENTITY=fake`, `MAILER=console` and the dev keys; any variable already set in the environment or `.env` wins (for example `DATABASE_URL`, `API_PORT`, `WORLD_PORT`, `WEB_PORT`). The email sign-in link is printed in the api log (`[mail] magic link for …`) and shown in the **dev mailbox** at http://localhost:3009 (change the port with `DEV_MAILBOX_PORT`). The web app reads `NEXT_PUBLIC_API_URL` (default `http://localhost:3001`), the optional `NEXT_PUBLIC_ASSETS_URL` (R2 public domain for the world sprite sheets; unset loads `/world/...` from `public/`; an invalid value stops the build) and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (public Cloudflare Turnstile site key embedded at build time; set it when the API verifies Turnstile, unset only for local dev/tests), and the optional `NEXT_PUBLIC_COFFEE_RADIO_YOUTUBE_URL` (YouTube link or video id of the coffee radio; unset plays the default video `9kzE8isXlQY`, an invalid link shows that the radio has no music link).

Pages: `/login`, `/auth/verify`, `/`, `/invite/[code]`, `/s/[spaceId]`.
