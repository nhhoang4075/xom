import { expect, test } from "bun:test";
import { createDocumentExtractor } from "#src/documents/document-extractor.ts";
import { zipOf } from "./zip-of.ts";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const extractor = createDocumentExtractor();

const styles = `<styleSheet>
<numFmts count="4">
<numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/>
<numFmt numFmtId="165" formatCode="#,##0 &quot;days&quot;"/>
<numFmt numFmtId="166" formatCode="[h]:mm"/>
<numFmt numFmtId="167" formatCode="[$-42A]d mmmm yyyy"/>
</numFmts>
<cellStyleXfs count="1"><xf numFmtId="14"/></cellStyleXfs>
<cellXfs count="7">
<xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="20"/><xf numFmtId="165"/><xf numFmtId="166"/><xf numFmtId="167"/>
</cellXfs>
</styleSheet>`;

async function rowOf(cells: [style: number, value: string][], workbook?: string) {
  const row = cells
    .map(([style, value], at) => `<c r="${String.fromCharCode(65 + at)}1" s="${style}"><v>${value}</v></c>`)
    .join("");
  const xlsx = zipOf({
    ...(workbook ? { "xl/workbook.xml": workbook } : {}),
    "xl/styles.xml": styles,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row>${row}</row></sheetData></worksheet>`,
  });
  return (await extractor.extract(XLSX, xlsx)).text.split("\n")[1]?.split("\t");
}

test("date and time cells are printed as dates and times", async () => {
  expect(
    await rowOf([
      [1, "46023"],
      [2, "46023.5625"],
      [3, "0.3125"],
      [6, "46023"],
    ]),
  ).toEqual(["01/01/2026", "01/01/2026 13:30", "07:30", "01/01/2026"]);
});

test("numbers stay numbers and elapsed hours keep counting past a day", async () => {
  expect(
    await rowOf([
      [0, "46023"],
      [4, "12"],
      [5, "1.5"],
      [1, "-3"],
    ]),
  ).toEqual(["46023", "12", "36:00", "-3"]);
});

test("workbooks that count from 1904 are read from 1904", async () => {
  expect(await rowOf([[1, "44561"]], '<workbook><workbookPr date1904="1"/></workbook>')).toEqual([
    "01/01/2026",
  ]);
});

test("serials before Excel's fake leap day count from the last day of 1899", async () => {
  expect(
    await rowOf([
      [1, "1"],
      [1, "59"],
      [1, "60"],
      [1, "61"],
    ]),
  ).toEqual(["01/01/1900", "28/02/1900", "29/02/1900", "01/03/1900"]);
});
