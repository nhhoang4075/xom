const dir = process.env.ZONEINFO_DIR ?? "/usr/share/zoneinfo";
const tabFile = Bun.file(`${dir}/zone.tab`);
if (!(await tabFile.exists()))
  throw new Error(`${dir}/zone.tab not found; set ZONEINFO_DIR to the tzdata folder.`);
const versionFile = Bun.file(`${dir}/+VERSION`);
const version = (await versionFile.exists()) ? (await versionFile.text()).trim() : "unknown";

const names = [
  ...new Set(
    (await tabFile.text())
      .split("\n")
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => line.split("\t")[2])
      .filter((name): name is string => Boolean(name)),
  ),
].sort();

const aliases: Record<string, string> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Coral_Harbour": "America/Atikokan",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Godthab": "America/Nuuk",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Mendoza": "America/Argentina/Mendoza",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Truk": "Pacific/Chuuk",
};
for (const [alias, canonical] of Object.entries(aliases)) {
  if (!names.includes(canonical))
    throw new Error(`Alias ${alias} points to ${canonical}, which is not in zone.tab.`);
  if (names.includes(alias)) throw new Error(`Alias ${alias} is already a canonical name.`);
}

const body = names.map((name) => `  "${name}",`).join("\n");
const aliasBody = Object.keys(aliases)
  .sort()
  .map((alias) => `  "${alias}": "${aliases[alias]}",`)
  .join("\n");
await Bun.write(
  new URL("../src/timezones.ts", import.meta.url),
  `export const TIMEZONES = [\n${body}\n  "UTC",\n] as const;\n\nexport const TIMEZONE_ALIASES = {\n${aliasBody}\n} as const satisfies Record<string, (typeof TIMEZONES)[number]>;\n`,
);
console.log(`${names.length + 1} time zones, ${Object.keys(aliases).length} aliases, tzdata ${version}`);
