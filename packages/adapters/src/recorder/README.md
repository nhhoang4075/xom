# Recorder adapters

Use `createRecorder(env)` from `@xom/adapters` for the `Recorder` port (F-MED-11, spec 03 §4 and 04 §11a). Only the caller can establish that everyone in the zone has consented. Both adapters check the room name `zone-{zoneId}` and the key `spaces/{spaceId}/recordings/{uuidv7}.mp4` before starting.

- `LiveKitRecorder` uses the media adapter's LiveKit settings and the private `OBJECT_STORE=r2` settings. The SDK sends the R2 upload credentials to LiveKit Egress. Use a trusted secure LiveKit endpoint and credentials scoped to the private bucket. A room composite includes cameras, microphones and screen shares. It writes one MP4 without a separate manifest. `getEgressStatus` lists the one egress by id; `egress-report.ts` maps its `EgressInfo` the same way for the webhook and for this check (starting, active or ending is `active`; an egress LiveKit no longer knows is `unsupported`).
- `FakeRecorder` runs locally with `APP_ENV=dev` or `test`, no LiveKit settings and `OBJECT_STORE=disk`. It writes an empty `video/mp4` to the disk store when stopped. `getEgressStatus` reports a running egress as `active` and a stopped one as `complete` with 1 byte and 1 second. It never calls LiveKit or simulates a webhook.

`startZoneRecording` returns the egress ID. A successful `stop` does not establish that an MP4 is ready. The LiveKit webhook supplies the final result. The application time limit does not override the project's Egress quota.

Run `bun test packages/adapters/test/recorder.test.ts` with no cloud credentials. The test uses a temporary directory and a local HTTP server.
