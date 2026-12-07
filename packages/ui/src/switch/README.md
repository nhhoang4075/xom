# Switch

## Purpose

A toggle that takes effect at once (mic, background blur), on Radix Switch. Spec: `spec/10-ui.md` section 6.1.

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `label` | `string` | required |  |
| `hint`, `hideLabel` |  |  |  |
| `checked`, `defaultChecked`, `onCheckedChange`, `disabled` |  |  |  |
| `loading` | `boolean` | `false` | For changes that wait for the server. |

## States

Default, hover, pressed, focus (double ring), disabled, loading. Only the thumb transform animates.

## Accessibility

`role="switch"` with `aria-checked`; the label is bound to it.

## Tokens

`accent`, `accent-hover`, `accent-pressed`, `border-control`, `surface`, `focus-ring`, `duration-fast`.

## Testing

`test/controls/controls.test.tsx`. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
