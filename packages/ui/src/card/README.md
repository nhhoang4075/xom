# Card

## Purpose

`Card` groups content on a `surface` background; `CardTray` is the grey tray that holds cards. Spec: `spec/10-ui.md` section 6.1 (Thẻ) and section 1 (card in a tray: tray 24 px, card 16 px, gap 8 px).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `as` | `"div" \| "section" \| "article" \| "aside"` | `"div"` | Card only. Pick the landmark that fits. |
| `padding` | `"none" \| "md" \| "lg"` | `"lg"` | Card only. 20 px or 24 px (app pages use 20 to 24 px); `none` for cards that hold full-bleed content. |
| native props | `HTMLAttributes` | | `className` is appended after the base class. |

`CardTray` takes only native `div` props. Its children are laid out in a column with an 8 px gap.

## States

Static containers: no hover, pressed or disabled state. A clickable card is a different component and does not exist yet.

## Accessibility

- A card has no role of its own. Use `as="section"` with `aria-label` or `aria-labelledby` when it is a named region.
- Text on `surface` and on `bg-subtle` is covered by `tokens/contrast.test.ts`.

## Tokens

`surface`, `border`, `text`, `bg-subtle`, `radius-lg`, `radius-2xl` (the tray radius minus its 8 px padding gives the card radius), `space-2`, `space-5`, `space-6`.

## Testing

Run `bun test packages/ui`. `test/card/card.test.tsx` checks the rendered element, padding and tray classes.
