import { describe, expect, test } from "bun:test";
import { createAdapters, createNotifier, FakeNotifier, WebPushNotifier } from "#src/index.ts";

describe("Notifier adapter selection", () => {
  test("uses the fake locally and requires all VAPID values in production", () => {
    expect(createNotifier({ APP_ENV: "dev" })).toBeInstanceOf(FakeNotifier);
    expect(createNotifier({ APP_ENV: "test" })).toBeInstanceOf(FakeNotifier);
    expect(() => createNotifier({ APP_ENV: "production" })).toThrow("VAPID_PUBLIC_KEY");
    expect(() => createNotifier({ APP_ENV: "production", VAPID_PUBLIC_KEY: "public" })).toThrow(
      "VAPID_PRIVATE_KEY",
    );
    expect(() =>
      createNotifier({
        APP_ENV: "production",
        VAPID_PUBLIC_KEY: "public",
        VAPID_PRIVATE_KEY: "private",
      }),
    ).toThrow("VAPID_SUBJECT");
    expect(
      createNotifier({
        APP_ENV: "production",
        VAPID_PUBLIC_KEY: "public",
        VAPID_PRIVATE_KEY: "private",
        VAPID_SUBJECT: "mailto:push@xom.app",
      }),
    ).toBeInstanceOf(WebPushNotifier);
    expect(() => createAdapters({ APP_ENV: "production" })).toThrow("VAPID_PUBLIC_KEY");
    expect(
      createAdapters({
        APP_ENV: "dev",
        MAILER: "console",
        IDENTITY: "fake",
        OBJECT_STORE: "disk",
        OBJECT_STORE_SECRET: "s".repeat(32),
      }).notifier,
    ).toBeInstanceOf(FakeNotifier);
  });
});
