import { expect, test } from "bun:test";
import { createDocumentExtractor } from "#src/documents/document-extractor.ts";
import { zipOf } from "./zip-of.ts";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const extractor = createDocumentExtractor();
const bytes = (text: string) => new TextEncoder().encode(text);

test("text and markdown are returned as written", async () => {
  expect(await extractor.extract("text/plain", bytes("Xin chào\nXóm"))).toEqual({
    text: "Xin chào\nXóm",
    truncated: false,
  });
  expect((await extractor.extract("text/markdown", bytes("# Đầu đề"))).text).toBe("# Đầu đề");
});

test("long text is cut and marked", async () => {
  const preview = await extractor.extract("text/plain", bytes("a".repeat(100_000)));
  expect(preview.text).toHaveLength(80_000);
  expect(preview.truncated).toBe(true);
});

test("a Word document gives one line per paragraph", async () => {
  const docx = zipOf({
    "word/document.xml":
      "<w:document><w:p><w:r><w:t>Đề cương</w:t></w:r></w:p><w:p><w:r><w:t>Tuần 1 &amp; 2</w:t></w:r></w:p></w:document>",
  });
  expect((await extractor.extract(DOCX, docx)).text).toBe("Đề cương\nTuần 1 & 2");
});

test("a slide deck lists the text of each slide in slide order", async () => {
  const slide = (text: string) => `<p:sld><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:sld>`;
  const pptx = zipOf({
    "ppt/slides/slide10.xml": slide("Kết"),
    "ppt/slides/slide2.xml": slide("Nội dung"),
    "ppt/slides/slide1.xml": slide("Mở đầu"),
  });
  expect((await extractor.extract(PPTX, pptx)).text).toBe(
    "--- 1 ---\nMở đầu\n--- 2 ---\nNội dung\n--- 10 ---\nKết",
  );
});

test("a spreadsheet gives tab separated rows from shared, inline and number cells", async () => {
  const xlsx = zipOf({
    "xl/sharedStrings.xml": "<sst><si><t>Tên</t></si><si><r><t>Điểm </t></r><r><t>số</t></r></si></sst>",
    "xl/worksheets/sheet1.xml":
      '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row><c r="A2" t="inlineStr"><is><t>An</t></is></c><c r="B2" s="1"/><c r="C2"><v>9.5</v></c></row></sheetData></worksheet>',
  });
  expect((await extractor.extract(XLSX, xlsx)).text).toBe("--- 1 ---\nTên\tĐiểm số\nAn\t\t9.5");
});

test("an archive lists the files inside it", async () => {
  const zip = zipOf({ "bai-1/đề.pdf": "x", "ghi-chú.txt": "y" });
  expect((await extractor.extract("application/zip", zip)).text).toBe("bai-1/đề.pdf\nghi-chú.txt");
});

test("a damaged or oversized office file is rejected", async () => {
  await expect(extractor.extract(DOCX, bytes("not a zip"))).rejects.toThrow();
  const huge = zipOf({ "word/document.xml": "a".repeat(6 * 1024 * 1024) });
  await expect(extractor.extract(DOCX, huge)).rejects.toThrow();
});

test("other types have no text preview", async () => {
  await expect(extractor.extract("image/png", bytes("x"))).rejects.toThrow();
});
