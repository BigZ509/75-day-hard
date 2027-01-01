# LOCKED75 design system

## Camera Roll

Today puts eight tasks in fixed positions. A completed task can show a proof photo, a check mark, or a time-of-day color with a label. An offline photo stays dimmed and marked pending until the server accepts it. Keep the task name readable over dark, bright and missing images. The red pencil marks the active tab, today and perfect days. Errors use words and an icon.

## Foundation

The app uses Next.js, TypeScript, Tailwind v4 and shadcn/ui. `app/theme.css` defines both color schemes with the semantic tokens used by the [Trophy components](https://ui.trophy.so/). Use those tokens for new controls. Familjen Grotesk is downloaded at build time and served locally. See `THIRD_PARTY_NOTICES.md` for upstream sources and changes.

Use a 4 px spacing grid, 16 px mobile page padding, 16 px body text and at least 12 px for captions. Keep touch targets at least 44 px square. Tab navigation respects the phone's safe area. Use the system theme unless the member chooses a theme in You. Test contrast, keyboard focus and long names in both themes.

## Screen layout

| Screen | Main content | Other actions |
|---|---|---|
| Today | Day, XP, streak and eight task frames | Squad progress, weekly recap and upcoming check-in |
| Friends | Squad members in a stable order, grouped activity and shared photos | Open a member's day, react, comment or open the photo wall |
| Ranks | Week selector, provisional or final status and daily XP by member | Review past weeks, ties and the weekly recap |
| Journey | Personal streak, eligible days and the 75-day calendar | Open a closed day, manage shared task photos and review private check-ins |
| You | Name, avatar and squad | Rules, goals, roadmaps, notifications, quiet hours, theme and sign-out |

## Components

Use `components/domain/frame.tsx` for a task, `proof-image.tsx` for proof and `photo-viewer.tsx` to open a photo. The audience control belongs to the author. The avatar picker keeps Save in reach while scrolling and labels each option. Use the existing buttons, inputs and drawers in `components/ui` and keep their keyboard behavior intact.

## Interactions and accessibility
- Tapping a photo task opens the native picker. Show the preview and audience choice before submission. Show explicit uploading, saved locally, accepted, late, rejected and retry states. Don't use dummy checkboxes for required photo proof.
- Animation only after confirmed acceptance; no blocking celebration. Reduced motion and accessible live status. Do not use color as sole indicator; pair labels/icons. No animation if offline draft only.
- Confirm destructive actions and rule changes, not ordinary logging. Preserve draft on dismiss with clear discard option.
- Verify 320–430px widths, landscape, keyboard, enlarged text, contrast, real iOS Safari and Android Chrome. Mock browser tests aren't equivalent to physical device tests.
