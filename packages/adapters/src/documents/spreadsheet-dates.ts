const DAY_MINUTES = 24 * 60;
const DAY_MS = DAY_MINUTES * 60_000;
const EPOCH_1900 = Date.UTC(1899, 11, 30);
const FAKE_LEAP_DAY_SERIAL = 60;
const EPOCH_1904 = Date.UTC(1904, 0, 1);
const LAST_SERIAL = 2_958_465;

export type DateFormat = "date" | "time" | "datetime" | "elapsed";

const BUILTIN_FORMATS: Record<number, DateFormat> = {
  14: "date",
  15: "date",
  16: "date",
  17: "date",
  18: "time",
  19: "time",
  20: "time",
  21: "time",
  22: "datetime",
  45: "time",
  46: "elapsed",
  47: "time",
};

function formatOfCode(code: string): DateFormat | null {
  if (/\[h+\]/i.test(code)) return "elapsed";
  const bare = code.replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, "").split(";")[0] ?? "";
  const hasTime = /[hs]/i.test(bare);
  const hasDate = /[yd]/i.test(bare) || (!hasTime && /m/i.test(bare));
  if (hasDate) return hasTime ? "datetime" : "date";
  return hasTime ? "time" : null;
}

export function cellDateFormats(stylesXml: string, decode: (value: string) => string): (DateFormat | null)[] {
  const custom = new Map<number, DateFormat | null>();
  for (const [tag] of stylesXml.matchAll(/<numFmt\b[^>]*>/g)) {
    const id = Number(/\bnumFmtId="(\d+)"/.exec(tag)?.[1]);
    custom.set(id, formatOfCode(decode(/\bformatCode="([^"]*)"/.exec(tag)?.[1] ?? "")));
  }
  const cellStyles = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs\s*>/.exec(stylesXml)?.[1] ?? "";
  return [...cellStyles.matchAll(/<xf\b[^>]*>/g)].map(([tag]) => {
    const id = Number(/\bnumFmtId="(\d+)"/.exec(tag)?.[1]);
    return custom.has(id) ? (custom.get(id) ?? null) : (BUILTIN_FORMATS[id] ?? null);
  });
}

const two = (value: number) => String(value).padStart(2, "0");

export function dateText(value: string, format: DateFormat, from1904: boolean): string {
  const serial = Number(value);
  if (!value || !Number.isFinite(serial) || serial < 0 || serial > LAST_SERIAL) return value;
  const minutes = Math.round(serial * DAY_MINUTES);
  const clock = `${two(Math.floor(minutes / 60) % 24)}:${two(minutes % 60)}`;
  if (format === "elapsed") return `${Math.floor(minutes / 60)}:${two(minutes % 60)}`;
  if (format === "time") return clock;
  const days = Math.floor(minutes / DAY_MINUTES);
  const beforeFakeLeapDay = !from1904 && days > 0 && days < FAKE_LEAP_DAY_SERIAL;
  const epoch = from1904 ? EPOCH_1904 : EPOCH_1900 + (beforeFakeLeapDay ? DAY_MS : 0);
  const date = new Date(epoch + days * DAY_MS);
  const day =
    !from1904 && days === FAKE_LEAP_DAY_SERIAL
      ? "29/02/1900"
      : `${two(date.getUTCDate())}/${two(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;
  return format === "datetime" ? `${day} ${clock}` : day;
}
