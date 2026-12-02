# design

Development design catalogue at `/design`: a page that shows every design token and the UI components from `@xom/ui`.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `DesignPage`: sets the page title and calls `notFound()` when `NODE_ENV` is `production`. |
| `_components/` | The catalogue sections; see its README. |

## Notes

- The page is not reachable in production; the check runs on every request.

## Testing

No tests in this folder. Token and component rules are checked in `packages/ui/test/`.
