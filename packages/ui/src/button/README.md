# Button

## Purpose

A native `<button>` with the five labelled variants and the icon variant from the design system. `ButtonLink` applies the same design to a native link. These components know nothing about Xom concepts. Spec: `spec/10-ui.md` section 6.1 (Nút).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `variant` | `"primary" \| "accent" \| "secondary" \| "ghost" \| "danger" \| "icon"` | `"secondary"` | `primary` is the ink button: one per screen. `accent` is the flat `accent-soft` fill. `danger` is a flat `danger` fill. `icon` is square, requires `aria-label` (enforced by the type) and shows a tooltip. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Height 32, 36 or 44 px (`--xom-size-control-*`). |
| `shape` | `"rounded" \| "pill"` | `"rounded"` | `pill` is for buttons inside HUD cards. |
| `tooltip`, `shortcut` | `string` | `aria-label` | Icon variant only. |
| `loading` | `boolean` | `false` | Disables the button, keeps its width, swaps the label for a spinner. |
| `loadingLabel` | `string` | `"Đang…"` | Text announced to screen readers while loading. |
| `type` | `"button" \| "submit" \| "reset"` | `"button"` | Never submits a form unless asked. |
| native props | `ButtonHTMLAttributes` | | `className` is appended after `xom-btn`. |

## ButtonLink

`ButtonLink` accepts native anchor props plus `variant`, `size` and `shape`, using the same defaults and design tokens as `Button`. It renders an `<a>` for navigation.

## States

- Default, hover, pressed: background steps through the `*-hover` and `*-pressed` tokens of each variant.
- Focus: `:focus-visible` draws a 2 px `focus-ring` outline with a 2 px gap (double ring).
- Disabled: `--xom-opacity-disabled`, `cursor: not-allowed`. Buttons are flat in every state: no gradient, no shadow.
- Loading: the label stays in layout but hidden, so the width does not change; a spinner is centred over it. The spinner stops turning when reduced motion is on (`prefers-reduced-motion` or `data-motion="reduce"`).

## Accessibility

- Keyboard focus is always visible and never removed.
- While loading the button carries `aria-busy="true"` and a visually hidden `loadingLabel`; the hidden label text is not read.
- An icon-only button must have `aria-label`; the tooltip is built in.
- Colour pairs are covered by `tokens/contrast.test.ts`.

## Tokens

Colour: `primary`, `primary-hover`, `primary-pressed`, `on-primary`, `accent-soft`, `accent-soft-hover`, `accent-soft-text`, `surface`, `surface-hover`, `surface-pressed`, `border-strong`, `text`, `text-muted`, `danger-text`, `danger`, `danger-hover`, `text-inverse`, `focus-ring`. Shape and type: `size-control-*`, `space-*`, `radius-md`, `radius-full`, `text-md`, `text-sm`, `font-weight-medium`, `opacity-disabled`, `duration-instant`, `duration-slower`, `ease-standard`.

## Testing

Run `bun test packages/ui`. `test/button/button.test.tsx` renders to static markup and checks the data attributes, the loading markup and the icon button name. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
