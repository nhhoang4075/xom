# Menu

## Purpose

`Menu` (dropdown) and `ContextMenu` (right click) on Radix, sharing one item list. Spec: `spec/10-ui.md` section 6.1 (Menu).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `items` | `MenuItem[]` | required | `key`, `label`, `onSelect`, optional `icon`, `shortcut`, `danger`, `disabled`, `group` (a heading; grouped items come after the ungrouped ones, each group behind a divider). |
| `trigger` | `ReactElement` | required for `Menu` |  |
| `children` | `ReactElement` | required for `ContextMenu` | The right-click area. |
| `align`, `open`, `onOpenChange` |  |  |  |

## States

Items are 32 px high with highlight, pressed and disabled states. Dangerous items are always moved to the end, in `danger` colour, after a divider.

## Accessibility

Keyboard navigation, typeahead, Esc and focus return come from Radix. Shortcuts are shown right-aligned in mono.

## Tokens

`surface-raised`, `surface-hover`, `surface-pressed`, `danger-text`, `danger-soft`, `border`, `radius-lg`, `shadow-md`, `z-popover`, `z-dialog`.

## Testing

`test/menu/menu.test.ts` checks the grouping rule. Hover, pressed and focus are checked by hand in the design catalog (`/design` in dev).
