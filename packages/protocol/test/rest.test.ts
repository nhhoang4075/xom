import { describe, expect, test } from "bun:test";
import { ErrorBody } from "#src/primitives.ts";
import { defineEndpoint } from "#src/rest/define.ts";
import {
  apiPath,
  CreateBoardPageRequest,
  CreateFileRequest,
  DEFAULT_API_VERSION,
  DEFAULT_DEVICE_SETTINGS,
  DeviceSettings,
  endpointById,
  endpointPath,
  endpoints,
  Profile,
  PurchaseResult,
  ReactionSummary,
  RecordingDto,
  RenameBoardPageRequest,
  ShowBoardPageRequest,
  UpdateMemberSettingsRequest,
  UpdateMeRequest,
  UpdateUserSettingsRequest,
  UpdateWhiteboardLibraryRequest,
} from "#src/rest/index.ts";

describe("endpoint", () => {
  test("a reaction summary exposes at most two valid names and a nonnegative integer total", () => {
    const summary = { displayNames: ["An", "Kim"], total: 5 };
    expect(ReactionSummary.parse(summary)).toEqual(summary);
    expect(ReactionSummary.safeParse({ ...summary, displayNames: ["An", "Kim", "Sam"] }).success).toBe(false);
    expect(ReactionSummary.safeParse({ ...summary, displayNames: [" "] }).success).toBe(false);
    for (const total of [-1, 1.5]) {
      expect(ReactionSummary.safeParse({ displayNames: [], total }).success).toBe(false);
    }
  });

  test("profile tabs allow anonymous reads and only spaces take a cursor", () => {
    const spaces = endpointById("listUserSpaces");
    const items = endpointById("listUserItems");
    for (const endpoint of [spaces, items]) {
      expect(endpoint.auth).toBe("optional");
      expect(endpoint.params.safeParse({ userId: "unknown" }).success).toBe(false);
    }
    expect(spaces.query.parse({})).toEqual({ limit: 20 });
    expect(spaces.query.parse({ limit: "100" })).toEqual({ limit: 100 });
    for (const limit of ["0", "101", "1.5"]) {
      expect(spaces.query.safeParse({ limit }).success).toBe(false);
    }
    expect("query" in items).toBe(false);
  });

  test("path: plural kebab-case nouns, nested at most 2 resource levels", () => {
    for (const e of endpoints) {
      if (e.absolute) continue;
      const segs = e.path.split("/").filter(Boolean);
      for (const s of segs) expect(s).toMatch(/^(:[a-zA-Z]+|\*[a-zA-Z]+|[a-z0-9]+(?:-[a-z0-9]+)*)$/);
      const idParams = segs.filter((s) => s.startsWith(":")).length;
      expect({ path: e.path, ok: idParams <= 2 }).toEqual({ path: e.path, ok: true });
    }
  });
  test("method + URL (including version) is unique, operationId is unique", () => {
    const keys = endpoints.map((e) => `${e.method} ${endpointPath(e)}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(endpoints.map((e) => e.operationId)).size).toBe(endpoints.length);
  });
  test("version: deprecated points to a real replacement with the same method and no lower version", () => {
    for (const e of endpoints.filter((x) => x.deprecated)) {
      const next = endpoints.find((x) => x.operationId === e.replacedBy);
      expect({ id: e.operationId, found: Boolean(next) }).toEqual({ id: e.operationId, found: true });
      expect(next?.method).toBe(e.method);
      expect((next?.version ?? DEFAULT_API_VERSION) >= (e.version ?? DEFAULT_API_VERSION)).toBe(true);
    }
  });
  test("endpointPath: v1 by default, v2 when declared, absolute kept as is", () => {
    expect(endpointPath({ path: "/me" })).toBe("/v1/me");
    expect(endpointPath({ path: "/me", version: 2 })).toBe("/v2/me");
    expect(endpointPath({ path: "/.well-known/jwks.json", absolute: true })).toBe("/.well-known/jwks.json");
    expect(apiPath("/me", 3)).toBe("/v3/me");
  });
  test("startEmailLogin counts 50 distinct emails per hour per IP and keeps the email limit", () => {
    expect(endpointById("startEmailLogin").rateLimit).toEqual([
      { limit: 5, window: "hour", scope: "email", onLimit: "continue" },
      { limit: 50, window: "hour", scope: "ip", distinctBy: "email" },
    ]);
  });
  test("defineEndpoint rejects invalid version declarations", () => {
    const base = {
      method: "GET",
      tag: "t",
      summary: "s",
      auth: "public",
      permission: "p",
      response: null,
    } as const;
    expect(() => defineEndpoint({ ...base, operationId: "xV0", path: "/x", version: 0 })).toThrow();
    expect(() =>
      defineEndpoint({ ...base, operationId: "xAbs", path: "/x", version: 2, absolute: true }),
    ).toThrow();
    expect(() => defineEndpoint({ ...base, operationId: "xDep", path: "/x", deprecated: true })).toThrow();
    expect(() => defineEndpoint({ ...base, operationId: "xDup", path: "/me" })).toThrow();
  });
  test("path params match the params schema", () => {
    for (const e of endpoints) {
      const names = [...e.path.matchAll(/[:*]([A-Za-z]+)/g)].map((m) => m[1]).sort();
      expect({ path: e.path, names: Object.keys(e.params?.shape ?? {}).sort() }).toEqual({
        path: e.path,
        names: names as string[],
      });
    }
  });
  test("purchases paid in Xu require Idempotency-Key", () => {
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
  test("PATCH settings is partial", () => {
    expect(UpdateUserSettingsRequest.safeParse({ theme: "dark" }).success).toBe(true);
    expect(
      UpdateUserSettingsRequest.safeParse({ revision: 3, notifications: { chat_dm: { email: false } } })
        .success,
    ).toBe(true);
    expect(UpdateUserSettingsRequest.safeParse({ theme: "pink" }).success).toBe(false);
    expect(UpdateMemberSettingsRequest.safeParse({ pinned: true }).success).toBe(true);
  });
  test("UpdateMeRequest trims affiliation and skills and enforces the public profile limits", () => {
    expect(UpdateMeRequest.parse({ affiliation: "  School  ", skills: ["  Math  "] })).toMatchObject({
      affiliation: "School",
      skills: ["Math"],
    });
    expect(
      UpdateMeRequest.safeParse({
        affiliation: "x".repeat(80),
        skills: Array.from({ length: 8 }, (_, index) => `${index}${"x".repeat(23)}`),
      }).success,
    ).toBe(true);
    expect(UpdateMeRequest.safeParse({ affiliation: " ", skills: [] }).success).toBe(false);
    expect(UpdateMeRequest.safeParse({ affiliation: "x".repeat(81) }).success).toBe(false);
    expect(UpdateMeRequest.safeParse({ skills: ["x".repeat(25)] }).success).toBe(false);
    expect(
      UpdateMeRequest.safeParse({ skills: Array.from({ length: 9 }, (_, i) => `Skill ${i}`) }).success,
    ).toBe(false);
    expect(UpdateMeRequest.safeParse({ skills: ["TypeScript", "typescript"] }).success).toBe(false);
  });
  test("Profile sharedSpaces allows a nullable lastVisitedAt", () => {
    const sharedSpace = {
      spaceId: "0194d6c0-0000-7000-8000-000000000002",
      name: "Shared space",
      lastVisitedAt: null,
    };
    expect(Profile.shape.sharedSpaces.parse([sharedSpace])).toEqual([sharedSpace]);
    expect(
      Profile.shape.sharedSpaces.parse([{ ...sharedSpace, lastVisitedAt: "2026-12-12T00:00:00.000Z" }]),
    ).toEqual([{ ...sharedSpace, lastVisitedAt: "2026-12-12T00:00:00.000Z" }]);
  });
  test("RecordingDto accepts a missing starter account", () => {
    const recording = {
      recordingId: "0194d6c0-0000-7000-8000-000000000002",
      status: "ready" as const,
      spaceId: "0194d6c0-0000-7000-8000-000000000003",
      zoneId: "0194d6c0-0000-7000-8000-000000000004",
      zoneName: "Meeting A",
      startedBy: null,
      startedAt: "2026-12-12T00:00:00.000Z",
      endedAt: "2026-12-12T00:30:00.000Z",
      durationMs: 1_800_000,
      sizeBytes: 1_024,
      expiresAt: "2027-01-11T00:30:00.000Z",
    };
    expect(RecordingDto.parse(recording)).toEqual(recording);
  });
  test("RecordingDto: processing and failed recordings have no size; cancelled ones are not listed", () => {
    const processing = {
      recordingId: "0194d6c0-0000-7000-8000-000000000002",
      status: "processing" as const,
      spaceId: "0194d6c0-0000-7000-8000-000000000003",
      zoneId: "0194d6c0-0000-7000-8000-000000000004",
      zoneName: "Meeting A",
      startedBy: null,
      startedAt: "2026-12-12T00:00:00.000Z",
      endedAt: "2026-12-12T00:30:00.000Z",
      durationMs: 1_800_000,
      sizeBytes: null,
      expiresAt: "2027-01-11T00:30:00.000Z",
    };
    expect(RecordingDto.parse(processing)).toEqual(processing);
    const failed = { ...processing, status: "failed" as const };
    expect(RecordingDto.parse(failed)).toEqual(failed);
    expect(RecordingDto.safeParse({ ...processing, status: "cancelled" }).success).toBe(false);
  });
  test("DeviceSettings defaults are valid, broken data falls back to the defaults", () => {
    expect(DeviceSettings.parse(DEFAULT_DEVICE_SETTINGS)).toEqual(DEFAULT_DEVICE_SETTINGS);
    const legacy = Object.fromEntries(
      Object.entries(DEFAULT_DEVICE_SETTINGS).filter(([key]) => key !== "skipPrejoin"),
    );
    expect(DeviceSettings.parse(legacy)).toEqual(DEFAULT_DEVICE_SETTINGS);
    expect(DeviceSettings.catch(DEFAULT_DEVICE_SETTINGS).parse({ version: 9 })).toEqual(
      DEFAULT_DEVICE_SETTINGS,
    );
  });
  test("purgeFile is DELETE /files/:fileId/permanent without a body", () => {
    const purge = endpointById("purgeFile");
    expect([purge.method, purge.path, purge.status, purge.response]).toEqual([
      "DELETE",
      "/files/:fileId/permanent",
      204,
      null,
    ]);
  });

  test("listSpaceFiles takes a trimmed q of 1-100 characters and a deleted flag; restoreFile is POST /files/:fileId/restore", () => {
    const list = endpointById("listSpaceFiles");
    expect(list.query.parse({ q: "  báo cáo  ", deleted: "true" })).toMatchObject({
      q: "báo cáo",
      deleted: true,
    });
    expect(list.query.parse({}).q).toBeUndefined();
    expect(list.query.safeParse({ q: "   " }).success).toBe(false);
    expect(list.query.safeParse({ q: "a".repeat(101) }).success).toBe(false);
    const restore = endpointById("restoreFile");
    expect([restore.method, restore.path, "status" in restore]).toEqual([
      "POST",
      "/files/:fileId/restore",
      false,
    ]);
  });
  test("CreateFileRequest leaves the size cap and the allowed types to the service so it can answer 413 and 415", () => {
    const base = { name: "a.exe", contentType: "application/x-msdownload", sizeBytes: 26 * 1024 * 1024 };
    expect(CreateFileRequest.parse(base)).toMatchObject(base);
    expect(CreateFileRequest.safeParse({ ...base, sizeBytes: 0 }).success).toBe(false);
  });
  test("CreateFileRequest folder is optional, trimmed, 1-60 characters, without a slash", () => {
    const base = { name: "notes.pdf", contentType: "application/pdf", sizeBytes: 1024 };
    expect(CreateFileRequest.parse(base).folder).toBeNull();
    expect(CreateFileRequest.parse({ ...base, folder: null }).folder).toBeNull();
    expect(CreateFileRequest.parse({ ...base, folder: "  Từ chat  " }).folder).toBe("Từ chat");
    expect(CreateFileRequest.parse({ ...base, folder: "a".repeat(60) }).folder).toBe("a".repeat(60));
    expect(CreateFileRequest.safeParse({ ...base, folder: "a".repeat(61) }).success).toBe(false);
    expect(CreateFileRequest.safeParse({ ...base, folder: "   " }).success).toBe(false);
    expect(CreateFileRequest.safeParse({ ...base, folder: "a/b" }).success).toBe(false);
  });
  test("private chat image selection is optional on the existing v1 route", () => {
    const endpoint = endpointById("getPrivateChatImage");
    expect(endpoint.path).toBe("/chat-messages/:chatMessageId/image");
    expect(endpoint.query?.parse({})).toEqual({});
    expect(endpoint.query?.parse({ chatImageId: "0194d6c0-0000-7000-8000-000000000002" })).toEqual({
      chatImageId: "0194d6c0-0000-7000-8000-000000000002",
    });
  });
  test("PurchaseResult excludes vote-required outcomes", () => {
    expect(PurchaseResult.safeParse({ outcome: "vote_required" }).success).toBe(false);
  });
});

describe("UpdateWhiteboardLibraryRequest", () => {
  const item = (id: string) => ({ id, status: "published", created: 1, elements: [{ type: "line" }] });

  test("accepts 200 items and refuses 201", () => {
    const items = (n: number) => Array.from({ length: n }, (_, i) => item(`i${i}`));
    expect(UpdateWhiteboardLibraryRequest.safeParse({ items: items(200), baseVersion: 0 }).success).toBe(
      true,
    );
    expect(UpdateWhiteboardLibraryRequest.safeParse({ items: items(201), baseVersion: 0 }).success).toBe(
      false,
    );
  });

  test("baseVersion is an integer of at least 0", () => {
    for (const baseVersion of [-1, 1.5, "1"]) {
      expect(UpdateWhiteboardLibraryRequest.safeParse({ items: [], baseVersion }).success).toBe(false);
    }
  });

  test("an item needs an id of 1..100 characters, a status, and an optional name of at most 200", () => {
    const ok = (i: object) =>
      UpdateWhiteboardLibraryRequest.safeParse({ items: [i], baseVersion: 0 }).success;
    expect(ok(item("a"))).toBe(true);
    expect(ok({ ...item("a"), name: "x".repeat(200) })).toBe(true);
    expect(ok({ ...item("a"), name: "x".repeat(201) })).toBe(false);
    expect(ok(item(""))).toBe(false);
    expect(ok(item("x".repeat(101)))).toBe(false);
    expect(ok({ ...item("a"), status: "draft" })).toBe(false);
    expect(ok({ ...item("a"), elements: ["not an object"] })).toBe(false);
  });
});

describe("whiteboard page requests", () => {
  test("a name is 1 to 60 characters after trimming", () => {
    for (const schema of [CreateBoardPageRequest, RenameBoardPageRequest]) {
      expect(schema.safeParse({ name: "  Ý tưởng  " }).data).toEqual({ name: "Ý tưởng" });
      expect(schema.safeParse({ name: "a".repeat(60) }).success).toBe(true);
      for (const name of ["", "   ", "a".repeat(61)]) expect(schema.safeParse({ name }).success).toBe(false);
    }
  });

  test("showing a page needs a uuid boardPageId", () => {
    expect(ShowBoardPageRequest.safeParse({ boardPageId: "x" }).success).toBe(false);
    expect(
      ShowBoardPageRequest.safeParse({ boardPageId: "01920000-0000-7000-8000-000000000002" }).success,
    ).toBe(true);
  });

  test("the six endpoints of F-COL-07 exist with the spec paths", () => {
    const urls = [
      "listBoardPages",
      "createBoardPage",
      "renameBoardPage",
      "deleteBoardPage",
      "duplicateBoardPage",
      "showBoardPage",
    ].map((id) => {
      const e = endpoints.find((x) => x.operationId === id);
      return `${e?.method} ${e?.path}`;
    });
    expect(urls).toEqual([
      "GET /spaces/:spaceId/board-pages",
      "POST /spaces/:spaceId/board-pages",
      "PATCH /board-pages/:boardPageId",
      "DELETE /board-pages/:boardPageId",
      "POST /board-pages/:boardPageId/duplicate",
      "PUT /space-items/:spaceItemId/board-page",
    ]);
  });
});
