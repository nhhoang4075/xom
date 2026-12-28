import { describe, expect, test } from "bun:test";
import { focusEarnsRecap, recapDuration, recapText } from "#src/rules/index.ts";

const MIN_MS = 60_000;
const at = (minutes: number) => minutes * MIN_MS;

describe("recap rules (F-SOC-05)", () => {
  test("a focus session earns a recap from 60 minutes", () => {
    expect(focusEarnsRecap(0, at(60))).toBe(true);
    expect(focusEarnsRecap(0, at(60) - 1)).toBe(false);
  });

  test("the duration is told in hours and minutes", () => {
    expect(recapDuration(0, at(45))).toBe("45 phút");
    expect(recapDuration(0, at(60))).toBe("1 giờ");
    expect(recapDuration(at(5), at(115))).toBe("1 giờ 50 phút");
  });

  test("the suggested text holds title, duration, people, room and documents", () => {
    const facts = { title: "Workshop Git", startedAt: 0, endedAt: at(110), peopleCount: 5 };
    expect(recapText({ ...facts, zoneName: "Sân khấu", fileNames: ["a.pdf", "b.docx"] })).toBe(
      "Workshop Git\n1 giờ 50 phút · 5 người · Sân khấu\nTài liệu: a.pdf, b.docx",
    );
  });

  test("the suggested text leaves out what the session does not have", () => {
    const alone = { title: "Phiên tập trung", startedAt: 0, endedAt: at(60), peopleCount: 1 };
    expect(recapText({ ...alone, zoneName: null, fileNames: [] })).toBe("Phiên tập trung\n1 giờ");
  });
});
