import { describe, expect, test } from "bun:test";
import { ErrorBody } from "../src/common.ts";
import {
  DEFAULT_DEVICE_SETTINGS,
  DeviceSettings,
  endpoints,
  PurchaseResult,
  UpdateMemberSettingsRequest,
  UpdateUserSettingsRequest,
} from "../src/rest/index.ts";

describe("endpoint", () => {
  test("path: danh từ số nhiều kebab-case, lồng tối đa 2 cấp tài nguyên", () => {
    for (const e of endpoints) {
      if (e.absolute) continue;
      const segs = e.path.split("/").filter(Boolean);
      for (const s of segs) expect(s).toMatch(/^(:[a-zA-Z]+|[a-z0-9]+(?:-[a-z0-9]+)*)$/);
      const idParams = segs.filter((s) => s.startsWith(":")).length;
      expect({ path: e.path, ok: idParams <= 2 }).toEqual({ path: e.path, ok: true });
    }
  });
  test("method + path không trùng, operationId không trùng", () => {
    const keys = endpoints.map((e) => `${e.method} ${e.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(endpoints.map((e) => e.operationId)).size).toBe(endpoints.length);
  });
  test("tham số path khớp schema params", () => {
    for (const e of endpoints) {
      const names = [...e.path.matchAll(/:([A-Za-z]+)/g)].map((m) => m[1]).sort();
      expect({ path: e.path, names: Object.keys(e.params?.shape ?? {}).sort() }).toEqual({
        path: e.path,
        names: names as string[],
      });
    }
  });
  test("mua bằng Xu bắt buộc Idempotency-Key", () => {
    for (const id of ["createSpacePurchase", "createUserPurchase", "contributeToFund", "upgradeSpaceItem"]) {
      expect(endpoints.find((e) => e.operationId === id)?.idempotent).toBe(true);
    }
  });
});

describe("DTO", () => {
  test("ErrorBody", () => {
    expect(
      ErrorBody.safeParse({ error: { code: "insufficient_funds", message: "Quỹ không đủ" } }).success,
    ).toBe(true);
    expect(ErrorBody.safeParse({ error: { code: "oops", message: "x" } }).success).toBe(false);
  });
  test("PATCH cài đặt là partial", () => {
    expect(UpdateUserSettingsRequest.safeParse({ theme: "dark" }).success).toBe(true);
    expect(
      UpdateUserSettingsRequest.safeParse({ revision: 3, notifications: { chat_dm: { email: false } } })
        .success,
    ).toBe(true);
    expect(UpdateUserSettingsRequest.safeParse({ theme: "pink" }).success).toBe(false);
    expect(UpdateMemberSettingsRequest.safeParse({ pinned: true }).success).toBe(true);
  });
  test("DeviceSettings mặc định hợp lệ, dữ liệu hỏng thì quay về mặc định", () => {
    expect(DeviceSettings.parse(DEFAULT_DEVICE_SETTINGS)).toEqual(DEFAULT_DEVICE_SETTINGS);
    expect(DeviceSettings.catch(DEFAULT_DEVICE_SETTINGS).parse({ version: 9 })).toEqual(
      DEFAULT_DEVICE_SETTINGS,
    );
  });
  test("PurchaseResult phân biệt completed / vote_required", () => {
    expect(PurchaseResult.safeParse({ outcome: "vote_required" }).success).toBe(false);
  });
});
