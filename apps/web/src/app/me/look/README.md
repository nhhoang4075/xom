# me/look

Route `/me/look` (S19 "Diện mạo"): change the character look.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `LookPage`: requires a signed-in user and opens the editor on their saved look. |
| `layout.tsx` | `LookLayout`: wraps the page in `OutsideFrame`. |
| `_components/` | Editor, preview and pickers. |

## Testing

No dedicated test file in this folder.
