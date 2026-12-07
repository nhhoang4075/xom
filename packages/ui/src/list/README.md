# List

## Purpose

`List` and `ListRow` for people, documents, events and notifications. Spec: `spec/10-ui.md` section 6.1 (List).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `title` | `string` | required |  |
| `description` | `string` |  | Makes the row 56 px instead of 40 px. |
| `leading`, `trailing` | `ReactNode` |  | Always visible. |
| `actions` | `ReactNode` |  | Secondary actions, shown on hover or focus, always on touch screens. |
| `onSelect`, `disabled` |  |  | Makes the main part a button. |

## States

Hover uses `surface-hover`; a selectable row also has pressed, focus (double ring) and disabled.

## Accessibility

A `ul` of `li`; the selectable part is a real button, so actions are not nested inside it. Hidden actions stay reachable by keyboard.

## Tokens

`surface-hover`, `surface-pressed`, `text-muted`, `focus-ring`, `radius-md`, `space-10`, `size-row-lg`.

## Testing

`test/list/list.test.tsx`. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
