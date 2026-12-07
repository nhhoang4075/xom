# RadioGroup

## Purpose

Native radios in a `fieldset`. Spec: `spec/10-ui.md` section 6.1.

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `label` | `string` | required | The `legend`. |
| `options` | `{ value, label, disabled? }[]` | required |  |
| `value`, `defaultValue`, `onValueChange`, `name`, `disabled`, `error` |  |  |  |

## States

Default, hover, pressed, focus (double ring), disabled, invalid.

## Accessibility

Native grouping and arrow keys; `error` is linked with `aria-describedby`.

## Tokens

`accent`, `accent-hover`, `accent-pressed`, `border-control`, `surface`, `danger`, `focus-ring`.

## Testing

`test/controls/controls.test.tsx`. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
