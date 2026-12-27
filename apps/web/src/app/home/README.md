# home

Feed `/home` (S4, spec/11). Sign-in is required. A user whose `needsOnboarding` is true is sent to `/onboarding`.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `HomePage`: the three columns. |
| `page.module.css` | Column layout and breakpoints. |

Below 768 px the left column is a drawer opened by the "Xóm của tôi" button (spec/11 S4).

## Testing

No dedicated test file.
