// Sinh tokens.css từ tokens.json. Chạy: bun run tokens (trong packages/ui).
// Không sửa tokens.css bằng tay.
import tokens from "#tokens/tokens.json";

type Dict = Record<string, unknown>;
const out: string[] = [];
const v = (name: string, value: unknown) => `  --xom-${name}: ${String(value)};`;

function flat(prefix: string, obj: Dict): string[] {
  return Object.entries(obj).flatMap(([k, val]) =>
    val !== null && typeof val === "object"
      ? flat(`${prefix}${k}-`, val as Dict)
      : [v(`${prefix}${k}`.replace(/\./g, "_"), val)],
  );
}

const colorVars = (mode: "light" | "dark") =>
  Object.entries(tokens.color[mode]).map(([k, val]) => v(`color-${k}`, val));
const shadowVars = (mode: "light" | "dark") =>
  Object.entries(tokens.shadow[mode]).map(([k, val]) => v(`shadow-${k}`, val));

out.push("/* Sinh tự động từ tokens.json bằng `bun run tokens`. Không sửa tay. */");
out.push('/* Chủ đề: mặc định theo hệ thống; ép bằng <html data-theme="light|dark">. */');
out.push("");
out.push(":root {");
out.push("  color-scheme: light dark;");
out.push(...flat("palette-", tokens.palette as Dict));
out.push(v("font-sans", tokens.font.sans));
out.push(v("font-serif", tokens.font.serif));
out.push(v("font-mono", tokens.font.mono));
for (const [k, w] of Object.entries(tokens.font.weight)) out.push(v(`font-weight-${k}`, w));
for (const [k, t] of Object.entries(tokens.text)) {
  out.push(v(`text-${k}`, t.size), v(`text-${k}-lh`, t.lineHeight), v(`text-${k}-tracking`, t.tracking));
}
out.push(...flat("space-", tokens.space as Dict));
out.push(...flat("radius-", tokens.radius as Dict));
out.push(...flat("blur-", tokens.blur as Dict));
out.push(...flat("opacity-", tokens.opacity as Dict));
out.push(...flat("z-", tokens.z as Dict));
out.push(...flat("breakpoint-", tokens.breakpoint as Dict));
out.push(...flat("size-", tokens.size as Dict));
out.push(...flat("duration-", tokens.motion.duration as Dict));
out.push(...flat("ease-", tokens.motion.easing as Dict));
out.push(...colorVars("light"), ...shadowVars("light"));
out.push("}");
out.push("");
out.push("@media (prefers-color-scheme: dark) {");
out.push('  :root:not([data-theme="light"]) {');
out.push(...[...colorVars("dark"), ...shadowVars("dark")].map((l) => `  ${l}`));
out.push("  }");
out.push("}");
out.push("");
out.push(':root[data-theme="dark"] {');
out.push("  color-scheme: dark;");
out.push(...colorVars("dark"), ...shadowVars("dark"));
out.push("}");
out.push(':root[data-theme="light"] {');
out.push("  color-scheme: light;");
out.push("}");
out.push("");
out.push("/* Giảm chuyển động: mọi thời lượng về gần 0, giữ thay đổi trạng thái tức thì. */");
out.push("@media (prefers-reduced-motion: reduce) {");
out.push("  :root {");
for (const k of Object.keys(tokens.motion.duration)) out.push(`    --xom-duration-${k}: 1ms;`);
out.push("  }");
out.push("}");
out.push(':root[data-motion="reduce"] {');
for (const k of Object.keys(tokens.motion.duration)) out.push(`  --xom-duration-${k}: 1ms;`);
out.push("}");
out.push(':root[data-motion="normal"] {');
for (const [k, v] of Object.entries(tokens.motion.duration)) {
  out.push(`  --xom-duration-${k}: ${v};`);
}
out.push("}");
out.push("");
out.push("/* Giảm trong suốt: HUD gần như đặc để chữ luôn đọc rõ trên bản đồ. */");
out.push("@media (prefers-reduced-transparency: reduce) {");
out.push("  :root { --xom-blur-hud: 0px; --xom-color-hud: var(--xom-color-hud-solid); }");
out.push("}");
out.push(
  ':root[data-transparency="reduce"] { --xom-blur-hud: 0px; --xom-color-hud: var(--xom-color-hud-solid); }',
);
out.push("");

await Bun.write(new URL("../tokens/tokens.css", import.meta.url), out.join("\n"));
console.log("tokens.css: %d dòng", out.length);
