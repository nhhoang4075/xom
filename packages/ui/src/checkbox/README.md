# Checkbox

## Purpose

A native checkbox with its label, for forms that have a Save button. Use `Switch` for a change that takes effect at once. Spec: `spec/10-ui.md` section 6.1.

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `label` | `string` | required | Clicking it toggles the box. |
| `hint`, `error` | `string` |  | Lines under the row. |
| native props | `input` props |  | `checked`, `defaultChecked`, `onChange`, `disabled`, `ref`. |

## States

Default, hover, pressed, focus (double ring), disabled (`opacity-disabled`), invalid (`danger` border). No loading state: the network action belongs to the Save button.

## Accessibility

A real `input type="checkbox"`; `error` sets `aria-invalid` and is linked with `aria-describedby`.

## Tokens

`accent`, `accent-hover`, `accent-pressed`, `on-accent`, `border-control`, `surface`, `surface-pressed`, `danger`, `danger-text`, `focus-ring`, `radius-xs`.

## Testing

`test/controls/controls.test.tsx` checks the label link and the error wiring. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
