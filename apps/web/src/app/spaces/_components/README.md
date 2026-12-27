# spaces/_components

## Files

| File | Responsibility |
| --- | --- |
| `explore.tsx` | `Explore`: heading, search by xóm name (`GET /spaces?q=`), disabled filters, the xóm grid from `GET /spaces` (loading, error with retry, empty, "Xem thêm") and the join mutation. |
| `explore.module.css` | Its styles. |
| `space-card.tsx` | `SpaceCard`: one xóm with its member counts and buttons: "Vào xóm" for a member, "Tham gia" and "Vào xem" otherwise, `JoinRequestAction` and "Vào xem" for an `approval` xóm. |
| `space-card.module.css` | Its styles. |
| `join-state.ts` | `joinStateOf`: which buttons a card shows (`member`, `join`, `approval`). |

## Testing

`apps/web/test/explore-join-state.test.ts`.
