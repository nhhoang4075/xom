# World config

Purpose: read and check the environment variables of `apps/world` once, at startup. A bad value throws before the server listens.

## Files

| File | Responsibility |
| --- | --- |
| `config.ts` | `WorldConfig` and `loadConfig(env)`. Uses `appEnv` from `@xom/adapters`. |

## Variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_ENV` | `production` | Runtime environment: `dev`, `test` or `production`. Unset or empty means `production`; any other value throws. |
| `DATABASE_URL` | required | PostgreSQL connection string. |
| `WORLD_PORT` | `3002` | HTTP and WebSocket port. `0` lets the OS choose (tests). |
| `WEB_ORIGIN` | required | The only origin allowed to open the WebSocket (see below). |
| `WORLD_INSTANCE` | `world-1` | Instance name. It is the consumer name and the suffix of the event-bus group `world:<name>`, so every running instance needs its own name. |

## Recorder variables

`main.ts` builds the `Recorder` with `createRecorder(process.env)` from `@xom/adapters`, outside `loadConfig`. With `LIVEKIT_*` set it needs `OBJECT_STORE=r2` and `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` (the private bucket that api serves recordings from). LiveKit Egress must be able to reach the HTTPS `WEB_ORIGIN` recording layout. Without `LIVEKIT_*` (only with `APP_ENV` `dev` or `test`) it needs `OBJECT_STORE=disk` with `OBJECT_STORE_SECRET` and `OBJECT_STORE_DIR`. A missing value throws at boot.

### Recording layout staging check

Use a staging space and test participants who consent, with synthetic camera, microphone, and screen content. Start a zone recording and verify LiveKit opens the `/recording-layout` route, starts capture, and writes one MP4 to private R2. Confirm the MP4 contains the microphone audio, shows the shared screen first, goes back to the active speaker after sharing stops, fits the camera strip and its overflow counter, and is playable after stopping. The local Twirp fixture verifies the request but cannot verify browser playback or an uploaded MP4. Do not log the recording layout query or copy an Egress URL with its token into reports.

## Rules

- `WEB_ORIGIN` must be one exact origin: an absolute URL with no `*`, no path and no trailing slash. In production it must be `https:`. The same rule is in `apps/api`. The origin is checked on every WebSocket upgrade to block cross-site WebSocket hijacking.
- `WORLD_PORT` must be an integer from 0 to 65535.
- `loadConfig` throws an `Error` (not an `AppError`); the process exits at boot.

## Testing

`test/world.test.ts` checks the valid cases (`APP_ENV=dev` with `http://localhost:3000`) and the rejected ones (`http://` in production, trailing slash, wildcard, missing `DATABASE_URL`).
