---
name: design-hillclimb
description: Improve how a UI screen or rendered image looks, one named defect at a time, with before and after captures for proof and a blind judge on longer runs. Use it for "make this page look better", "improve the UX and UI", a "design pass" or "hillclimb", "tighten the layout", "too much blank space", "the text is too small", "fix the spacing", A/B/C mockups or comparison images to pick from, attended or overnight. Not for edge alignment (gridlines) or PR images (pr-visuals).
---

# Design hillclimb

Improve a screen or a rendered image one defect at a time. Captures prove each change is better, and the owner makes the taste calls. The yardstick is `references/rubric.md`: gates that reject a change, eight scored criteria, and when to keep, offer or drop.

Changes to what's shown, to behavior or to a shared contract are never automatic: they become options. Nothing is pushed, merged or opened as a PR until the owner says so.

## Pick the size

- **Quick pass:** one screen or component, someone's there to look, a handful of fixes. Most requests are this.
- **Mockups:** they want to choose between directions.
- **Full run:** a family of screens or images, shared components, or an unattended session. Follow `references/full-run.md`, which adds a frozen baseline, a run folder and the blind judge.

Ask for a plan first only when they ask for one. Then write it in chat and wait.

## Before any edit

Read the rubric's owner calls and gates, the project's design policy and instructions, and `.agents/design-hillclimb.md` if it exists (capture commands, fixtures, recorded owner calls; `references/settings-example.md` shows one). Don't propose anything the owner has declined.

If the checkout is on the branch of a PR about something else, work on a new branch from the default one, in a separate worktree if the tree has changes in it.

Capture the screen as it is now, with real or seeded data, at the sizes people see it: a phone and a desktop width for a page, the displayed size for an image. Include its emptiest and its fullest state, since a layout that works for ten items often breaks for one.

## Quick pass

1. Look at the captures and list the defects worst first, each with the rubric criterion it fails and where it is. Decorating isn't fixing: every change answers a defect someone can point at.
   Text under 4.5:1 contrast (3:1 for large text), a page that scrolls sideways and a phone that shows a shrunken desktop page are defects, so fix them now. They aren't taste calls, even if the fix needs a darker gray or a narrower layout.
2. Fix them one at a time, inside the screen itself where possible, with the project's own tokens and components. Change reading order in the markup, never with CSS `order`, which moves the screen but not the focus order.
3. Capture the same states again, plus a width between the two, about 1024. Measure what you claim: contrast from the computed colors, sideways scroll from `scrollWidth`. Check each fix on its own region, then look over the whole screen for what it made worse. A fix that costs something elsewhere is an option, not a keep.
4. Show before and after together, then report. Taste calls go in the same message as options, recommendation first.

## Mockups

Make 2 to 4 directions that differ in one named way each (density, hierarchy, layout), not in polish, on the real content and at the same size. Put today's version beside them, label them A, B and C, and say in a line what each gains and gives up, and which you'd pick. Show pictures before you ask about looks. Build the one they choose, and keep the others out of the project's files.

## Report

Lead with the picture. Keep it to the fixes, the options and what you didn't check, in about 15 lines.

```
Invoice page: 3 fixed, 1 option. Not committed.

Fixed
- Totals sat 600 px from their line items, so they're stacked under them now. Card 1,240 → 860 px wide, labels 4.1 → 6.0 px at display size.
- Two blank rows under a short note: the note takes its row's height.
- The status chip was the loudest thing on the page. It uses the muted style now.
Option (needs you)
- Line items in two columns: 30% taller, labels 5.2 → 6.4 px. I'd keep one column.
Checked: 390 and 1440, light and dark, an empty invoice and a 40-line one.
Not checked: printing.
```
