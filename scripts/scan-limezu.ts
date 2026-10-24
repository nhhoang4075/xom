// `bun run scan:limezu`: lists the LimeZu Character Generator layers extracted into assets-private/limezu-full/
// and writes assets-private/limezu-full/manifest.json, which design/avatar-layout.html and design/avatar-lab.html
// read (a static page cannot list a directory). assets-private/ is git-ignored: LimeZu files must never be committed.
// Extract first, e.g.:
//   unzip -q -o ~/Downloads/moderninteriors-win.zip '2_Characters/Character_Generator/Bodies/16x16/*.png' (same for
//   Eyes, Outfits, Hairstyles, Accessories, 0_Premade_Characters) from inside assets-private/limezu-full/.
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..", "assets-private", "limezu-full");
const gen = "2_Characters/Character_Generator";

const files = (dir: string): string[] => {
  const abs = join(root, gen, dir, "16x16");
  if (!existsSync(abs)) return [];
  return readdirSync(abs)
    .filter((f) => f.toLowerCase().endsWith(".png"))
    .sort();
};
const rel = (dir: string, f: string) => `${gen}/${dir}/16x16/${f}`;

const bodies = files("Bodies").map((f) => ({ id: f.replace(/\.png$/i, ""), file: rel("Bodies", f) }));
const eyes = files("Eyes").map((f) => ({ id: f.replace(/\.png$/i, ""), file: rel("Eyes", f) }));
const premades = files("0_Premade_Characters").map((f) => ({
  id: f.replace(/\.png$/i, ""),
  file: rel("0_Premade_Characters", f),
}));

// Outfit_<style>_<color>, Hairstyle_<style>_<color>, Accessory_<style>_<Name>_<color>
const outfits = files("Outfits").flatMap((f) => {
  const m = /^Outfit_(\d+)_(\d+)\.png$/i.exec(f);
  return m ? [{ id: f.replace(/\.png$/i, ""), file: rel("Outfits", f), style: m[1], color: m[2] }] : [];
});
const hairstyles = files("Hairstyles").flatMap((f) => {
  const m = /^Hairstyle_(\d+)_(\d+)\.png$/i.exec(f);
  return m ? [{ id: f.replace(/\.png$/i, ""), file: rel("Hairstyles", f), style: m[1], color: m[2] }] : [];
});
const accessories = files("Accessories").flatMap((f) => {
  const m = /^Accessory_(\d+)_(.+)_(\d+)\.png$/i.exec(f);
  return m
    ? [
        {
          id: f.replace(/\.png$/i, ""),
          file: rel("Accessories", f),
          style: `${m[1]}_${m[2]}`,
          color: m[3],
        },
      ]
    : [];
});

const manifest = {
  version: 1,
  frame: { w: 16, h: 32 },
  sheet: { w: 896, h: 656 },
  premades,
  bodies,
  eyes,
  outfits,
  hairstyles,
  accessories,
};
writeFileSync(join(root, "manifest.json"), `${JSON.stringify(manifest)}\n`);
console.log(
  `manifest.json: ${premades.length} premade, ${bodies.length} body, ${eyes.length} eyes, ${outfits.length} outfit, ${hairstyles.length} hairstyle, ${accessories.length} accessory`,
);
