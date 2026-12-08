# human-check

Implementations of the `HumanCheck` port (spec/03 §4).

| File | What it is |
| --- | --- |
| `turnstile.ts` | `TurnstileHumanCheck`: posts the token and the secret key to Cloudflare `siteverify` and passes only when `success` is `true`. An empty token or one over 2048 characters is refused without a call. A non-2xx answer or no answer within 10 s throws, so the request fails instead of passing. The token and the secret key are never logged. |
| `fake.ts` | `FakeHumanCheck`: always passes. Only for `APP_ENV` `dev` or `test`. |
