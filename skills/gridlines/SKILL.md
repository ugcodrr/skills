---
name: gridlines
description: Draw vertical guide lines down an interface, find every item that misses its line, and fix paddings so sidebars, toolbars, panels, menus, dialogs and tables share a few edges. Use it for "align this", "fix the padding", "the margins are off" or "seem crammed", "it sits a bit too low", "edges don't line up", "alignment pass", "optical alignment", "icon column", or when a layout "looks off" because of its edges. Not for row heights, section spacing or a scored design pass (design-hillclimb).
---

# Gridlines

Draw the guide lines first, then move the items. When you're done, every container has two or three named lines, and every item sits on one or has a written reason not to. The model is Karri Saarinen's redraw of the Linear sidebar: one line through the icons, one through the labels, one through every trailing item.

**Scope:** horizontal edges and the vertical center of rows, on the pages the user named and the overlays those pages own. This is a padding pass, so row heights, hit areas, control sizes, colors, type, radii and section spacing stay as they are. If closing a gap needs one of them, leave the gap, note its size, and ask.

## 1. Find the target

Read the project's design policy (`DESIGN.md`, or the design rules in `AGENTS.md` or `CLAUDE.md`). Edge lines it records ("text sits 16px in, controls 8px in") are the target, and only the owner changes them.

## 2. Draw and measure

Run the app with real data, since empty and logged-out states hide most of the rows that misalign. Measure each page and each overlay it owns (menus, selects, popovers, dialogs, sheets), at 1440px and at 390px.

```sh
PW_DIR=<dir with playwright> TAG=<state> node <this skill's folder>/scripts/audit.mjs <url> .agents/gridlines <width> [prep.mjs]
```

- `prep.mjs` default-exports `async (page) => {}` and opens the overlay, switches the tab or signs in. `TAG` names that state in the file name.
- If Playwright is missing, install it in a scratch folder, never the project: `npm i --prefix <scratch> playwright`, then `npx --prefix <scratch> playwright install chromium` (add `--with-deps`, which needs root, if Linux says a shared library is missing), and set `PW_DIR=<scratch>`. In a live browser, evaluate `scripts/probe.js` in the page instead, call `window.__gridlines()`, and take a screenshot.
- Put a `.gitignore` holding `*` in `.agents/gridlines/`.
- Exit 0 means every row is on its lines, 1 that one missed, 2 that it couldn't measure.

Each `##` block is one container. Leading values count from its left edge, trailing values from its right. On the capture, lead and label are red, box and icon center faint red, trailing blue, trailing center amber.

```
## Sidebar  x0 w240
   lead 16px  box 8px  icon center 24px  label 40px  trailing 16px  trailing center 24px
   MISS y212 label: 43px vs 40px  Views
```

Check each miss on the capture before acting on it, because the probe groups items into rows by their center and can put one in the wrong row. A container with no block wasn't measured: pass its selector in `CONTAINERS`.

## 3. Decide each container's lines

Take the first that applies: the line the policy names, the neighbor's line when they share an edge (stacked panels, a toolbar over a table), or the line most rows already sit on. A drawn edge (a table's rules, a card border, a divider) is a line too, and the one people notice first, so text above or below it starts on that edge rather than on the inset inside it. `references/lines.md` says which items belong on which line, and lists the optical corrections. Read it before the first fix.

## 4. Fix, then draw again

- Move the outlier, never the majority. If 9 rows sit at 8px and the tab strip at 20px, the tab strip moves.
- Change the container's padding, or a shared inset variable that the rows and the header both read. A margin on one item (`ml-[3px]`) means the next row added will miss again.
- Use the project's spacing tokens. If the line needs a value off the scale, the container's padding is wrong, not the scale.

Repeat until every item is within 1px of its line at both widths, and wrapped toolbars still end on the trailing line at 390px. A miss that survives two rounds goes in the report with its size.

## Report

Add any new line to the design policy, beside its existing edge rules. If the project has no policy, list the lines in the report and don't create one.

```
Issues page, 1440 and 390
| Where              | Before                   | After                   |
| Sidebar, Views row | icon and label 3px right | on the 24px icon column |
| Toolbar            | title 4.5px above center | one center line         |
Not covered: the command palette (needs sign-in), the empty inbox.
```

Show the guide captures with it. "Not covered" lists the states you couldn't reach and the gaps you left on purpose.
