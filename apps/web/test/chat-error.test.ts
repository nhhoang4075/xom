import { describe, expect, test } from "bun:test";
import { formatChatError } from "#src/lib/world/chat-error.ts";

describe("formatChatError", () => {
  test("formats rate_limited with retryAfterMs", () => {
    expect(
      formatChatError({
        refType: "chat:send",
        code: "rate_limited",
        retryAfterMs: 3000,
      }),
    ).toBe("Chờ 3 giây trước khi gửi tiếp.");

    expect(
      formatChatError({
        refType: "chat:send",
        code: "rate_limited",
        retryAfterMs: 500,
      }),
    ).toBe("Chờ 1 giây trước khi gửi tiếp.");

    expect(
      formatChatError({
        refType: "chat:send",
        code: "rate_limited",
      }),
    ).toBe("Gửi tin nhắn quá nhanh. Vui lòng chờ một lúc rồi thử lại.");
  });

  test("formats zone and permission errors clearly without blaming", () => {
    expect(formatChatError({ refType: "chat:send", code: "not_in_zone" })).toBe(
      "Cần vào trong phòng để gửi tin nhắn vào kênh này.",
    );
    expect(formatChatError({ refType: "chat:send", code: "zone_locked" })).toBe(
      "Phòng đang khoá. Cần được mở khoá để gửi tin.",
    );
    expect(formatChatError({ refType: "chat:send", code: "zone_private" })).toBe(
      "Phòng riêng tư. Cần quyền truy cập để gửi tin.",
    );
    expect(formatChatError({ refType: "chat:send", code: "knock_pending" })).toBe(
      "Yêu cầu xin vào phòng đang chờ duyệt.",
    );
    expect(formatChatError({ refType: "chat:send", code: "forbidden" })).toBe(
      "Chưa có quyền gửi tin nhắn trong kênh này.",
    );
    expect(formatChatError({ refType: "chat:send", code: "forbidden" }, "dm")).toBe(
      "Người này không nhận tin nhắn trực tiếp từ bạn.",
    );
  });

  test("fallback hides the internal code and instructs to retry later", () => {
    expect(formatChatError({ refType: "chat:send", code: "internal" })).toBe(
      "Chưa gửi được tin nhắn. Vui lòng thử lại sau.",
    );
  });
});

describe("formatChatError mentionAll", () => {
  test("explains a forbidden @all to a member", () => {
    const text = formatChatError({ refType: "chat:send", code: "forbidden" }, "space", { mentionAll: true });
    expect(text).toContain("@all");
  });

  test("keeps the generic forbidden text without @all", () => {
    const text = formatChatError({ refType: "chat:send", code: "forbidden" }, "space");
    expect(text).not.toContain("@all");
  });
});
