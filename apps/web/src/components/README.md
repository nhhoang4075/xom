# components

Shared UI components of the web app that are not tied to one route.

## Files

| File | Responsibility |
| --- | --- |
| `avatar.tsx` | `Avatar`: turns a `photoKey` into a URL and draws it with `ProfilePhoto` from `@xom/ui` (spec/10-ui.md section 6.1, profile photo). |
| `outside-frame.tsx` | `OutsideFrame`: common frame of pages outside a xóm (spec/11 section 1). |
| `outside-bar.tsx` | `OutsideBar`: floating top bar with the logo and, when signed in, the account menu. Feed, explore, search and notifications are added with their pages. |
| `centered-card.tsx` | `CenteredCard`: a 400 px card in the middle of the page. |
| `form-message.tsx` | `FormError` and `Hint` text. |
| `system-message.tsx` | `SystemMessage`: layout of the not-found and error screens (S20). |
| `*.module.css` | Styles of the component with the same name. |

## Testing

No tests in this folder. The fallback letter, colours and presence marks are tested in `packages/ui/test/profile-photo/`.
