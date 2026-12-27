# onboarding/_components

## Files

| File | Responsibility |
| --- | --- |
| `onboarding-flow.tsx` | `OnboardingFlow`: the current step, the look being made and where to go at the end. |
| `step-progress.tsx` | `StepProgress`: the progress bar of the three steps. |
| `name-step.tsx` | `NameStep`: display name and username, checked while typing. |
| `character-step.tsx` | `CharacterStep`: preview in 4 directions, "Ngẫu nhiên" and the free styles, with the picker of `/me/look`. Always saves, since saving is what marks the character as chosen. |
| `photo-step.tsx` | `PhotoStep`: upload a photo or save the head of the character as the photo; can be skipped. |
| `*.module.css` | Styles of the component with the same name. |

## Testing

`apps/web/test/onboarding-flow.test.tsx`. The canvas drawing of the portrait has no test.
