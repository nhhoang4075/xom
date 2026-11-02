// Trích mẫu chân từ file xuất của sprite-lab (phần chủ dự án vẽ tay) thành design/leg-templates.json.
// Mỗi khung: từ hàng r0 trở xuống chỉ còn màu quần, giày và viền; mỗi điểm được mã hoá theo VAI TRÒ
// (o viền, a-d quần từ tối đến sáng, x-y giày từ tối đến sáng) để tô lại theo từng outfit.
// Dùng: bun run scripts/extract-leg-templates.ts <file-sprite-edits.json> [tên nhân vật] [khoá dáng]
const [, , input, name = "Alex", shape = "2,1,1"] = process.argv;
if (!input) throw new Error("thiếu đường dẫn file xuất của sprite-lab");
const edits = JSON.parse(await Bun.file(input).text());
const frames: Record<string, string> = edits[name]?.[shape];
if (!frames) throw new Error(`không có ${name} / ${shape} trong file`);

const ROLE: Record<string, string> = {
  "3a3a50": "o",
  "46465e": "a",
  "565972": "b",
  "787d93": "c",
  "8091a5": "d",
  "5a444a": "x",
  "6f494d": "y",
};
const hex = (b: Buffer, p: number) =>
  [b[p]!, b[p + 1]!, b[p + 2]!].map((v) => v.toString(16).padStart(2, "0")).join("");

const out: Record<string, { r0: number; rows: string[] }> = {};
const skipped: string[] = [];
for (const [key, b64] of Object.entries(frames)) {
  const [col, row] = key.split(",").map(Number) as [number, number];
  if (row === 0) {
    skipped.push(`${key} (hàng đứng yên, Xóm không dùng)`);
    continue;
  }
  const b = Buffer.from(b64, "base64");
  const rowRoles = (y: number) => {
    let s = "",
      ok = true,
      any = false;
    for (let x = 0; x < 16; x++) {
      const p = (y * 16 + x) * 4;
      if (!b[p + 3]) {
        s += ".";
        continue;
      }
      any = true;
      const r = ROLE[hex(b, p)];
      if (!r) {
        ok = false;
        s += "?";
      } else s += r;
    }
    return { s, ok, any };
  };
  // r0 = hàng cao nhất mà từ đó xuống đáy toàn màu quần/giày/viền
  let r0 = 32;
  for (let y = 31; y >= 0; y--) {
    const r = rowRoles(y);
    if (!r.any) {
      if (r0 === 32) continue;
      else break;
    }
    if (!r.ok) break;
    r0 = y;
  }
  out[key] = { r0, rows: Array.from({ length: 32 - r0 }, (_, i) => rowRoles(r0 + i).s) };
}
await Bun.write(
  new URL("../design/leg-templates.json", import.meta.url),
  JSON.stringify(
    {
      note: "Sinh bởi scripts/extract-leg-templates.ts từ phần vẽ tay của chủ dự án; không sửa tay",
      source: { name, shape },
      roles: "o viền; a-d quần tối→sáng; x-y giày tối→sáng",
      templates: out,
    },
    null,
    1,
  ),
);
console.log(
  Object.entries(out)
    .map(([k, v]) => `${k}:r0=${v.r0}`)
    .join(" "),
);
if (skipped.length) console.log("bỏ qua:", skipped.join("; "));
