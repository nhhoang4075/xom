# Badge

## Purpose

A small status marker in three forms: a text label, a count and a dot. Roles, "Mới" and "Đang diễn ra" are all labels with a tone. It knows nothing about Xom concepts. Spec: `spec/10-ui.md` section 6.1 (Badge).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `variant` | `"label" \| "count" \| "dot"` | `"label"` | Decides which of the props below are required. |
| `tone` | `"neutral" \| "accent" \| "success" \| "warning" \| "danger"` | `"neutral"` | Soft background with the matching text colour. |
| `children` | `ReactNode` | | Label only. |
| `count` | `number` | | Count only. Shown as `99+` above `max`. |
| `max` | `number` | `99` | Count only. |
| `label` | `string` | | Dot only. Accessible name of the dot. |

`formatBadgeCount(count, max)` is exported for places that need the same text outside a badge.

## States

A badge is not interactive, so it has no hover, pressed or disabled state. The count uses tabular numbers so digits do not jump.

## Accessibility

- Meaning is never carried by colour alone: a dot has `role="img"` and an `aria-label`, a count is a number, a label is text.
- A count has no name of its own; place it next to the thing it counts, or add a visually hidden description there.
- Tone pairs (`*-text` on `*-soft`) are checked in `tokens/contrast.test.ts`. A dot uses the text colour of its tone, so it keeps at least 4.5:1 on the surface.

## Tokens

Colour: `bg-subtle`, `text-muted`, `accent-soft`, `accent-soft-text`, `success-soft`, `success-text`, `warning-soft`, `warning-text`, `danger-soft`, `danger-text`. Shape and type: `radius-xs`, `radius-full`, `space-1_5`, `space-2`, `space-5`, `text-xs`, `text-2xs`, `font-weight-medium`.

## Testing

Run `bun test packages/ui`. `test/badge/badge.test.tsx` checks the 99+ rule (more than 99 shows `99+`, from spec section 6.1), custom `max`, negative and fractional input, and the dot's accessible name.
