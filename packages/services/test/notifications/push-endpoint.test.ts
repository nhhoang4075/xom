import { describe, expect, test } from "bun:test";
import { isSafePushEndpoint } from "#src/notifications/push-subscriptions.ts";

describe("isSafePushEndpoint", () => {
  test("accepts https endpoints of public push services", () => {
    expect(isSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isSafePushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isSafePushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isSafePushEndpoint("https://wns2-par02p.notify.windows.com/w/?token=abc")).toBe(true);
    expect(isSafePushEndpoint("https://fcm.googleapis.com./fcm/send/abc")).toBe(true);
  });

  test("rejects other schemes, credentials, ports, IP literals and hosts that are not push services", () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://user:pass@fcm.googleapis.com/abc",
      "https://127.0.0.1/abc",
      "https://169.254.169.254/latest/meta-data",
      "https://[::1]/abc",
      "https://localhost/abc",
      "https://intranet/abc",
      "https://evil.example.com/abc",
      "https://fcm.googleapis.com.evil.example.com/abc",
      "https://fcm.googleapis.com:8443/abc",
      "not a url",
    ]) {
      expect(isSafePushEndpoint(endpoint)).toBe(false);
    }
  });
});
