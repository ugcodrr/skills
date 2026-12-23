# Where the lines go

## Text line and box line

Each container has one text line (labels, headings, values, bare icons) and at most one box line (buttons, selects, inputs, pills, chips). Inset a boxed control at the edge so its own label lands on the text line: box line = text line minus the box's horizontal padding. With a 16px text line and 8px button padding, the box sits at 8px. The probe doesn't measure a label inside a box, so check that sum yourself.

## Sidebars and lists

- **Icons sit on one column:** left-aligned on the box line, or centered on one vertical line. Pick one per sidebar. Icons of different widths (a 14px dot beside a 20px glyph) center on the column, or the labels after them stagger.
- **Labels start on one text line,** after the icon column plus the gap, in every row: nav items, the workspace switcher, favorites, teams.
- **Section headers start on the icon column's leading edge,** not on the label line.
- **Nested items indent by exactly one column:** the child's icon sits where the parent's label starts. A child without an icon starts its label on the child text line. Never indent by an arbitrary 12 or 20px.
- **A logo or avatar wider than the icon column** starts on the box line and still puts its name on the text line. Size the gap after it, not the text line.
- **Trailing badges and counts** sit on the trailing line or the trailing center line, the same one as the toolbar buttons above them.

## Top bars and toolbars

- Every item in a bar centers on one horizontal line. Measure centers, not tops: a 24px button and a 16px icon share a center.
- In a desktop app window, the first bar's line is the window controls' center (the traffic lights on macOS), even when they sit above or below the bar's middle.
- The bar's first item starts on the container's text or box line. Its last item ends on the trailing line or centers on the trailing center line. A toolbar is a row of the panel below it, not its own grid.
- Trailing controls of different widths (a count badge, a 28px icon button, a 20px icon) center on one vertical line. Same-width controls align their trailing edge.

## Panels and the frame

- Panels that share an edge share the line: the filters on a table toolbar end exactly under the trailing edge of the panel above.
- The window frame (navbar, status bar) gets its own line from the window edge, shared by the first and last item of every frame bar.
- Inside one product area, every panel uses the same text line. Areas may differ (dense data panels at 8px, settings pages at 16px) when the policy says so.

## Tables

- A table with full-width rules and no outer border shares one edge with the page: the title above, the rules, the first column's text, the note and the buttons below. Drop the first cell's leading padding and the last cell's trailing padding instead of indenting everything else to match the cells.
- A table inside a bordered card or with row highlights keeps its cell padding, and its text shares the card's text line.
- Numbers end on the trailing line, under a header aligned the same way.

## Optical corrections

- **Align the content, not the affordance.** When a select's label must end on a trailing line, put its chevron before the label.
- **Invisible borders count.** A transparent 1px border offsets the label by 1px. Take it back with a -1px margin on that side.
- **Icon viewBox padding counts.** A 24px icon drawn in a 20px area sits 2px in from its box. The probe measures the SVG box, so check the glyph by eye. Correct with the icon's size or the column, not per row.
- **Tabs align their label, not their hit area.** Drop the tab list's padding and pull the strip in so the first label's ink sits on the text line.
- **Round shapes look smaller.** A circle on a line overhangs it by about 1px compared with a square of the same size. A play triangle centers on its visual mass, about 1px toward the point.
- **Text side bearing is 0 to 1px.** Never correct it per glyph.

## Shapes

Buttons and fields in one container are all rounded rectangles or all pills. One special control (the single primary compose button) may differ when the policy says why. Radii are outside this pass, so report a mix instead of changing it.
