# @xom/ui

Shared design tokens and React components of Xóm. The full design rules are in [`spec/10-ui.md`](../../spec/10-ui.md); the token preview is [`design/ui-preview.html`](../../design/ui-preview.html); the live catalog of tokens and components is the `/design` page of `apps/web` (dev builds only).

## Package layout

```
packages/ui
├── tokens/
│   ├── tokens.json         source of truth of every token (edited by hand)
│   ├── tokens.css          --xom-* CSS variables, generated from the JSON (never edited by hand)
│   └── contrast.test.ts    WCAG AA contrast checks
├── scripts/
│   ├── build-tokens.ts     tokens.json -> tokens.css
│   └── build-preview.ts    tokens.css + design/ui-preview.src.html -> design/ui-preview.html
├── src/
│   ├── index.ts            exports every component (`import { Button } from "@xom/ui"`)
│   ├── <component>/        one folder per component
│   │   ├── <component>.tsx
│   │   ├── <component>.css (only when needed; uses --xom-* tokens only)
│   │   ├── index.ts
│   │   └── README.md       purpose, props, states, accessibility, tokens, testing
│   └── shared/             shared functions and type declarations that are not components
└── test/
    ├── rules/              package-wide rules enforced by tests
    └── <component>/        behaviour tests, subfolders mirror `src/`
```

Current components: `badge`, `button`, `card`, `checkbox`, `dialog`, `empty-state`, `field`, `icon`, `list`, `logo`, `menu`, `popover`, `profile-photo`, `radio-group`, `segmented-control`, `select`, `skeleton`, `switch`, `tabs`, `toast`, `tooltip`. Only primitives that **know no Xóm concept** belong here (button, input, card and so on). `profile-photo` takes a ready URL and `logo` is the brand mark. Things with a Xóm name of their own (resolving a `photoKey`, role badge, room chip, Xu wallet and so on) live in `apps/web` and are built from these primitives.

## Adding a component

1. Read its section in `spec/10-ui.md` §6 and copy the concrete values (size, radius, states, `aria-*`) as requirements. If one cannot be done yet, stop and ask the project owner; do not replace it with something "simpler".
2. Create `src/<name>/` with `<name>.tsx`, `<name>.css` if needed, `index.ts` and `README.md` following the existing components (all of `Purpose`, `Props`, `States`, `Accessibility`, `Tokens`, `Testing`).
3. CSS classes start with `xom-`; component-local variables do not start with `--xom-` (for example `--button-height`); colors, sizes, spacing, radius, shadows and durations all come from semantic tokens. No raw color values, no raw palette, no theme switching of its own.
4. Add `export * from "./<name>/index.ts";` to `src/index.ts`.
5. Add `test/<name>/<name>.test.tsx` for behaviour derived from the spec, and add new color pairs to `tokens/contrast.test.ts` when using a color that is not checked yet.
6. Add a showcase with every state to the `/design` page (`apps/web/src/app/design/_components/`).
7. Run `bun run check`. The rules in `test/rules/` report a missing README or `index.ts`, raw color values, or `--xom-*` variables that do not exist.

A module that uses hooks, context or attaches its own event handlers starts with `"use client"`, so a server component can render it.

Code conventions: floating layers (menu, select, popover, tooltip) open 8px from their trigger (`sideOffset={8}`), written inline, no shared constant; no comments in code, explanations live in the component README; `radix-ui` supplies the behaviour of dialog, menu, popover, tooltip, tabs, select and switch, `lucide-react` the icons; identifiers and file names in English, kebab-case files, PascalCase components; imports inside the package use `#src/...` with the file extension.

## Source of truth

| File | What it is | Edit by hand? |
|---|---|---|
| `tokens/tokens.json` | **Source of truth**: palette, light and dark semantic colors, type, spacing, radius, shadows, z-index, breakpoints, motion, HUD sizes | Yes |
| `tokens/tokens.css` | `--xom-*` CSS variables generated from the JSON | **No**, run `bun run tokens` |
| `tokens/contrast.test.ts` | WCAG AA contrast checks for text and background pairs, including HUD text over the map | Add a pair when adding a color token |

## How tokens are generated

The script writes no comments into `tokens.css`; the conventions of the generated file are recorded here:

- The file is generated from `tokens/tokens.json` with `bun run tokens` and is never edited by hand.
- The theme follows the system by default; force it with `<html data-theme="light|dark">`.
- With reduced motion every duration drops to near zero and state changes stay instant.
- With reduced transparency the HUD is almost opaque so text always stays readable over the map.

`tokens.json` -> `scripts/build-tokens.ts` -> `tokens/tokens.css` (then Biome format) -> `scripts/build-preview.ts` embeds the CSS into `design/ui-preview.src.html` to produce `design/ui-preview.html`. Edit only `tokens.json`, then run:

```sh
cd packages/ui
bun run tokens   # regenerate tokens.css (Biome formatted) and design/ui-preview.html
bun run preview  # only rebuild design/ui-preview.html from design/ui-preview.src.html
bun test         # contrast, package rules, component tests
```

The `/design` page reads `tokens.json` directly (no copied values), so a new token appears there without editing the page.

## Using it in the web app (Next.js)

```tsx
import { Button, Field } from "@xom/ui";

<Field label="Tên xóm" />
<Button variant="primary" type="submit">Tạo xóm</Button>
```

Each component loads its own CSS file when imported, so nothing else goes into `globals.css`. `@xom/ui` is listed in `transpilePackages` of `apps/web`; tokens must be loaded once (`@import "@xom/ui/tokens.css"` in `globals.css`).

## Styling rules

Plain CSS with the tokens, no Tailwind: CSS Modules in `apps/web`, one stylesheet per component with `xom-` prefixed classes here.

- Components use **semantic tokens** only (`--xom-color-text-muted`), never the raw palette (`--xom-palette-gray-600`). The raw palette only defines tokens.
- Theme: follows the system by default. The account light or dark setting sets `data-theme="light|dark"` on `<html>`. Reduced motion: `data-motion="reduce"`. Reduced transparency: `data-transparency="reduce"`.
- Fonts: `next/font/google` with `Geist`, `Geist_Mono`, `Source_Serif_4`, `subsets: ["latin", "vietnamese"]` is **required**.

## Using it in the game (Phaser)

Phaser cannot read CSS variables. `packages/world-view` imports `@xom/ui/tokens.json` and takes the presence, role, Xu and room lock colors from `color.light` / `color.dark` (converting `#RRGGBB` to the number `0xRRGGBB`). Text drawn on the canvas (avatar names) uses the same `font.sans`.

## Rules enforced by tests

`bun test` in `packages/ui` also runs the rules in `test/rules/`:

| Rule | Checks |
|---|---|
| `token-references` | Every `--xom-*` used in `packages/ui/src` and `apps/web/src` exists in `tokens.css` |
| `no-literal-colors` | CSS in `packages/ui/src` has no hex, `rgb()`, `hsl()` or named colors, does not read the raw `--xom-palette-*` palette and does not switch themes itself |
| `component-folders` | Every component folder has a `README.md` with all template sections, an `index.ts`, a `<name>.tsx` file, and is exported from `src/index.ts` |

## Naming

`--xom-<group>-<name>`: `color`, `shadow`, `text` (size, `-lh`, `-tracking`), `space`, `radius`, `z`, `duration`, `ease`, `size`, `blur`, `opacity`, `breakpoint`, `palette`. A dot in a key becomes `_` (`--xom-space-0_5`).
