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

const body = names.map((name) => `  "${name}",`).join("\n");
await Bun.write(
  new URL("../src/timezones.ts", import.meta.url),
  `export const TIMEZONES = [\n${body}\n  "UTC",\n] as const;\n`,
);
console.log(`${names.length + 1} time zones, tzdata ${version}`);
