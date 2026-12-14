# Skeleton

## Purpose

A placeholder block shaped like a line, a card or a video tile. Spec: `spec/10-ui.md` section 6.1 (Skeleton).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `variant` | `"line" \| "card" \| "tile"` | `"line"` |  |
| native props | `span` props |  | Use `className` or `style` for other sizes. The variant sizes sit in `:where()` (zero specificity), so a single class from the caller always wins. |

## States

Invisible for the first 300 ms, then shown with a 1.2 s shimmer. The shimmer is off with reduced motion.

## Accessibility

`aria-hidden`; the region that loads should carry `aria-busy` or say "Đang tải…".

## Tokens

`bg-subtle`, `surface-hover`, `duration-shimmer`, `radius-xs`, `radius-md`, `radius-lg`.

## Testing

`test/skeleton/skeleton.test.tsx` checks the 300 ms delay.
