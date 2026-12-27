import { cellDateFormats, type DateFormat, dateText } from "./spreadsheet-dates.ts";
import { listZipEntries, readZipEntry } from "./zip-entries.ts";

const MAX_XML_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_XML_BYTES = 20 * 1024 * 1024;

export function decodeText(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes).replace(/^\uFEFF/, "");
}

export function cleanText(text: string): string {
  const normalized = text.normalize("NFC");
  const cleaned = Array.from(normalized).filter((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code === 9 || code === 10 || code === 13 || !(code <= 31 || (code >= 127 && code <= 159));
  });
  return cleaned.join("").trim();
}

function decodeXmlText(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_entity, code: string) => {
    if (code === "amp") return "&";
    if (code === "lt") return "<";
    if (code === "gt") return ">";
    if (code === "quot") return '"';
    if (code === "apos") return "'";
    const point = code.startsWith("#x")
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10);
    return Number.isFinite(point) && point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
  });
}

function officeXml(bytes: Uint8Array) {
  const entries = new Map(listZipEntries(bytes).map((entry) => [entry.name, entry]));
  let total = 0;
  return (name: string): string | null => {
    const entry = entries.get(name);
    if (!entry) return null;
    total += entry.uncompressedSize;
    if (total > MAX_TOTAL_XML_BYTES) throw new Error("The document is too large to read.");
    return decodeText(readZipEntry(bytes, entry, MAX_XML_BYTES));
  };
}

function textRuns(xml: string, tag: string): string {
  const run = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}\\s*>`, "g");
  return [...xml.matchAll(run)].map((match) => decodeXmlText(match[1] ?? "")).join("");
}

function numberedParts(bytes: Uint8Array, pattern: RegExp) {
  return listZipEntries(bytes)
    .flatMap(({ name }) => {
      const number = pattern.exec(name)?.[1];
      return number ? [{ name, number: Number(number) }] : [];
    })
    .sort((a, b) => a.number - b.number);
}

export function extractDocxText(bytes: Uint8Array): string {
  const xml = officeXml(bytes)("word/document.xml");
  if (xml === null) throw new Error("The DOCX file has no readable document text.");
  return xml
    .split(/<\/w:p\s*>/)
    .map((paragraph) =>
      [...paragraph.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t\s*>/g)]
        .map((match) => decodeXmlText(match[1] ?? ""))
        .join(""),
    )
    .filter(Boolean)
    .join("\n");
}

export function extractPptxText(bytes: Uint8Array, maxChars: number): string {
  const read = officeXml(bytes);
  let text = "";
  for (const { name, number } of numberedParts(bytes, /^ppt\/slides\/slide(\d+)\.xml$/)) {
    const lines = (read(name) ?? "")
      .split(/<\/a:p\s*>/)
      .map((paragraph) => textRuns(paragraph, "a:t"))
      .filter(Boolean);
    text += `--- ${number} ---\n${lines.join("\n")}\n`;
    if (text.length > maxChars) break;
  }
  return text;
}

function columnIndex(reference: string | undefined): number | null {
  const letters = reference?.match(/^[A-Z]{1,3}/)?.[0];
  if (!letters) return null;
  return [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

type Workbook = {
  shared: readonly string[];
  formats: readonly (DateFormat | null)[];
  from1904: boolean;
};

function cellText(attributes: string, body: string, { shared, formats, from1904 }: Workbook): string {
  if (/\bt="inlineStr"/.test(attributes)) return textRuns(body, "t");
  const value = textRuns(body, "v");
  if (/\bt="s"/.test(attributes)) return shared[Number(value)] ?? "";
  if (/\bt="/.test(attributes) && !/\bt="n"/.test(attributes)) return value;
  const format = formats[Number(/\bs="(\d+)"/.exec(attributes)?.[1] ?? 0)];
  return format ? dateText(value, format, from1904) : value;
}

function rowText(row: string, workbook: Workbook): string {
  const cells: string[] = [];
  for (const [, attributes = "", body = ""] of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c\s*>)/g)) {
    const at = columnIndex(/\br="([^"]+)"/.exec(attributes)?.[1]) ?? cells.length;
    while (cells.length < at) cells.push("");
    cells[at] = cellText(attributes, body, workbook);
  }
  return cells.join("\t").trimEnd();
}

export function extractXlsxText(bytes: Uint8Array, maxChars: number): string {
  const read = officeXml(bytes);
  const workbook: Workbook = {
    shared: (read("xl/sharedStrings.xml") ?? "").split(/<\/si\s*>/).map((item) => textRuns(item, "t")),
    formats: cellDateFormats(read("xl/styles.xml") ?? "", decodeXmlText),
    from1904: /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(read("xl/workbook.xml") ?? ""),
  };
  let text = "";
  for (const { name, number } of numberedParts(bytes, /^xl\/worksheets\/sheet(\d+)\.xml$/)) {
    text += `--- ${number} ---\n`;
    for (const row of (read(name) ?? "").split(/<\/row\s*>/)) {
      const line = rowText(row, workbook);
      if (line) text += `${line}\n`;
      if (text.length > maxChars) return text;
    }
  }
  return text;
}
