# Select

## Purpose

A one-line select on Radix Select with the same label, hint and error as `Field`. Spec: `spec/10-ui.md` section 6.1 (Input, select).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `label`, `hint`, `error`, `hideLabel` | as `Field` |  |  |
| `options` | `{ value, label, disabled? }[]` | required |  |
| `width` | `"fill" \| "setting"` | `"fill"` | `setting` is the shared 240 px of setting rows. |
| `value`, `defaultValue`, `onValueChange`, `placeholder`, `name`, `disabled`, `loading` |  |  |  |

## States

36 px, `border-control`; focus and open: `accent` border with the 3 px `accent-ring`; error: `danger` border. A long label is cut with an ellipsis. Loading disables and shows a spinner.

## Accessibility

Keyboard and ARIA from Radix; the label is bound to the trigger.

## Tokens

`border-control`, `accent`, `accent-ring`, `danger`, `surface`, `surface-raised`, `size-select-width`, `shadow-md`, `z-popover`, `z-dialog`.

## Testing

`test/controls/controls.test.tsx`. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
