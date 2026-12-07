# SegmentedControl

## Purpose

A pill frame with 2 to 4 choices. Spec: `spec/10-ui.md` section 6.1 (Segmented control).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `label` | `string` | required | Accessible name of the group. |
| `options` | tuple of 2 to 4 `{ value, label, disabled? }` | required |  |
| `value`, `defaultValue`, `onValueChange`, `disabled`, `loading` |  |  |  |

## States

Selected option: `surface` with a 1 px `border`. Hover, pressed, focus (double ring), disabled; loading locks the group and shows a spinner.

## Accessibility

Native radios, so arrow keys move the choice.

## Tokens

`bg-subtle`, `surface`, `border`, `text`, `text-muted`, `focus-ring`, `radius-full`.

## Testing

`test/controls/controls.test.tsx`. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
