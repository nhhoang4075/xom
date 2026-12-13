# Popover

## Purpose

A small floating panel opened by a trigger, for a short piece of content that is not a list of commands (use `Menu` for commands). Built on Radix Popover. Used by the notification bell in the top bar (`spec/11-screens.md` S17).

## Props

| Prop | Type | Default | Notes |
|---|---|---|---|
| `trigger` | `ReactElement` | required | The button that opens it. |
| `label` | `string` | required | Accessible name of the panel. |
| `align` | `"start" \| "center" \| "end"` | `"end"` | |
| `className` |  |  | Extra class on the panel, for a caller that changes its size (for example `width: fit-content`). |
| `open`, `onOpenChange` |  |  | Optional controlled state. |
| `children` | `ReactNode` | required | Content. |

## States

Opens with a short fade and slide. Width 380 px at most, never wider than the screen; taller content scrolls.

## Accessibility

The panel is a `dialog` named by `label`. Focus goes to the panel itself, not to the first control inside it, so no tooltip opens by itself. Esc or a click outside closes it and focus returns to the trigger.

## Tokens

`surface-raised`, `border`, `text`, `radius-lg`, `shadow-md`, `space-3`, `z-popover`, `z-dialog`, `duration-base`.

## Testing

`test/popover/popover.test.tsx` runs in happy-dom: it opens from the trigger and closes with Esc.
