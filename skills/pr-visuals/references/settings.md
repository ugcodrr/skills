# Settings

## `.agents/pr-visuals.json`: how to run the app

Once per project. Start from `pr-visuals.json` in this folder.

- `setup` runs in a worktree the script creates, and again when that worktree moves to another commit.
- `build` runs on both sides unless `--no-build`, which still builds a worktree the script created if it was last built at another commit.
- `serve` starts the app on `$PORT`, and `ready` is the path that answers once it's up. Without `serve`, each shot's `path` is a file in the checkout, opened directly: a static build (`dist/index.html`) or plain HTML.
- `env` reaches setup, build and the server, along with `TZ`, `PR_VISUALS_SEED` and `PR_VISUALS_NOW`, which a seed script can read.
- Capture defaults: `viewport`, `colorScheme`, `locale`, `timezone`, `now`, `seed`.

## `shots.json`: what to capture

Start from `shots.json` in this folder. Top-level fields set defaults for every shot.

| Field | Use |
|---|---|
| `name`, `path` | Required. `path` is the route (`/settings?tab=billing`), or a file without `serve` |
| `title` | The window title. Default: the path |
| `viewport`, `colorScheme` | Default 1280x800, light |
| `selector` | Capture just this element. Use it when the rest of the page is noise |
| `fullPage` | Capture the whole scrolling page |
| `prep` | Steps before the capture: `{ "click": sel }`, `{ "hover": sel }`, `{ "fill": [sel, text] }`, `{ "press": "Escape" }`, `{ "waitFor": sel }`, `{ "wait": ms }`, with Playwright selectors (CSS, `text=Save`) |
| `wait` | Settle time after load and after `prep`, in ms (default 300) |
| `only: "after"` | One panel, for a screen the base doesn't have |
| `before`, `after` | Fields that replace the shot's on that side, for a route, label or click that differs |
| `layout` | `row` or `column`. Default: a row when both captures together are at most 950 CSS px wide |
| `theme` | Backdrop: `blurple`, `ocean`, `mint`, `sunset` or `graphite` |
