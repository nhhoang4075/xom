# Icon

## Purpose

Draws a `lucide-react` icon with the Xóm stroke and sizes. Spec: `spec/10-ui.md` section 5.

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `icon` | `LucideIcon` | required |  |
| `size` | `16 \| 20 \| 24` | `20` | 16 in text and chips, 20 in HUD buttons and menus, 24 in the phone dock. |
| `label` | `string` |  | Gives the icon a name; without it the icon is hidden from screen readers. |

## States

Static. Colour follows `currentColor`; stroke is 1.75.

## Accessibility

A lone icon button still needs `Button variant="icon"` with `aria-label`, which also adds the tooltip.

## Tokens

None of its own.

## Testing

`test/logo/logo.test.tsx` checks stroke, size and hiding.
