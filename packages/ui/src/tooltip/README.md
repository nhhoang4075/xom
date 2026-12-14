# Tooltip

## Purpose

A short name for a control, with its shortcut key if any, on Radix Tooltip. Spec: `spec/10-ui.md` section 6.1 (Tooltip). Icon buttons add it themselves.

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `content` | `string` | required |  |
| `shortcut` | `string` |  |  |
| `side` |  | `"top"` |  |
| `open`, `onOpenChange` |  |  |  |
| `children` | `ReactElement` | required | The element that triggers it; it must take a ref. |

## States

Opens after 400 ms of hover (no shorter delay when moving between controls) and at once on deliberate keyboard focus. Dialog autofocus skips a tooltip trigger by focusing the dialog container; the tooltip still opens normally when the trigger receives keyboard focus or hover.

## Accessibility

Esc closes it. A disabled button receives no pointer events, so it shows no tooltip.

## Tokens

`surface-inverse`, `text-inverse`, `text-xs`, `font-mono`, `radius-sm`, `z-tooltip`, `duration-fast`.

## Testing

`test/controls/controls.test.tsx` checks the delay constant. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
