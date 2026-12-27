# spaces/_components

## Files

| File | Responsibility |
| --- | --- |
| `explore.tsx` | `Explore`: heading, search by xóm name (`GET /spaces?q=`), the xóm grid from `GET /spaces` (loading, error with retry, empty, "Xem thêm") and the join mutation. |
| `explore.module.css` | Its styles. |
| `space-card.tsx` | `SpaceCard`: a space photo or the initial of the space name, member and online counts, stars, level, and the entry or join action for the viewer. |
| `space-card.module.css` | Its styles. |
| `join-state.ts` | `joinStateOf`: which buttons a card shows (`member`, `join`, `approval`). |

## Testing

`apps/web/test/explore-join-state.test.ts`.
