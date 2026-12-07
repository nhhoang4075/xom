# Tabs

## Purpose

Underline tabs for pages and pill tabs for panels, on Radix Tabs. Spec: `spec/10-ui.md` section 6.1 (Tabs).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `label` | `string` | required | Name of the tab list. |
| `items` | `{ value, label, content, disabled? }[]` | required |  |
| `variant` | `"underline" \| "pill"` | `"underline"` |  |
| `value`, `defaultValue`, `onValueChange` |  | first item |  |

## States

Default, hover, pressed, focus (double ring), selected, disabled.

## Accessibility

`role="tablist"`; left and right arrows switch tabs.

## Tokens

`primary`, `accent-soft`, `accent-soft-text`, `border`, `border-strong`, `text-muted`, `focus-ring`.

## Testing

`test/controls/controls.test.tsx`. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
