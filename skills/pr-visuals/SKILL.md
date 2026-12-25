---
name: pr-visuals
description: Before and after screenshots for a PR that changes what users see in a web app. It captures the same routes and states on the base and the branch and frames each pair in one PNG for the PR description. Use it when a PR changes UI, for "before and after", "screenshots for the PR", "visuals", "show what changed", "add this image to the PR", and before calling a UI PR done. Not for proving non-visual output is unchanged (diff-proof) or fixing alignment (gridlines).
---

# PR visuals

Produce one framed image per visible change: the base on one side, the PR on the other, differing only where the code does. A reviewer should see the change at a glance, without checking out the branch.

Uploading an image or editing a PR description is public, and most image hosts can't delete, so ask first every time.

## 1. Set up once per project

`.agents/pr-visuals.json` says how to build and serve the app. `references/settings.md` lists its fields and the shot fields, with an example of each beside it. Serve seeded or mocked data: a live backend changes between the two runs for reasons that aren't the PR.

Playwright goes in a scratch folder, never the project:

```sh
npm i --prefix ~/.cache/pr-visuals/playwright playwright
npx --prefix ~/.cache/pr-visuals/playwright playwright install chromium
```

If Linux says a shared library is missing, add `--with-deps` to the second command. It needs root.

## 2. Pick the shots

List them in `.agents/pr-visuals/<pr>/shots.json` (the branch name with `/` as `-` when there's no PR yet).

- One shot per visible change, in the state where it shows: the open menu, the filled form, the error. Crop to the component when the rest of the page is noise.
- Dark mode or a phone viewport only when the PR touches them.
- Three sharp shots beat ten that make the reviewer hunt.

## 3. Run it

From the repo root:

```sh
node <this skill's folder>/scripts/pr-shots.mjs --pr 123      # the PR against its merge-base
node <this skill's folder>/scripts/pr-shots.mjs               # this checkout against its merge-base with the default branch
node <this skill's folder>/scripts/pr-shots.mjs --pr 123 --only delete-dialog --no-build
```

`--base` and `--head` take a ref or a folder. `--reframe` redraws the frames after you change only a title, layout or theme. The clock, `Math.random`, animations, locale and time zone are frozen.

Exit 0 means every pair differs, 1 that a pair is identical, 2 that something couldn't be captured (logs are in the output's `raw/`). A warning about uncommitted changes, or a checkout that isn't at the PR head, means the images show work the PR doesn't have: say so.

## 4. Look at every image

Exit 0 doesn't mean a shot shows the change, so open each PNG.

- **Looks the same:** pick another state, route or crop, and rerun it with `--only`. After two tries, drop it and list it in the report.
- **Something moves** (a timestamp, a random avatar, a spinner): seed the data, add a `waitFor` or mock the request. Don't crop it out quietly.
- **Outlines** mark what changed. They also mark content that only shifted down, so check they point at the PR's change. `--no-marks` removes them.
- **A difference nobody expected** is a finding. Tell the user before the images go anywhere.

## 5. Put them on the PR, with the user's OK

By default, hand over the folder: dragging the PNGs into the description on GitHub hosts them, and keeps them private on a private repo. Use another host only when the project has one or the user names it.

If you edit the description, start from the live body (`gh pr view <n> --json body`), since an older draft drops images. Put the images between `<!-- pr-visuals -->` and `<!-- /pr-visuals -->` so a rerun replaces them. Don't post them as a comment unless asked.

## Report

```
pr-visuals for #123: base main at 410996fb, head feat/restyle at 8c6d1bed

- settings: /settings, 1280x800 light → .agents/pr-visuals/123/settings.png
- delete-dialog: /projects/1, after clicking "Delete project" → delete-dialog.png
- footer: looks the same (the PR doesn't touch it), dropped

Not frozen: avatars load from a CDN; they match in this run.
Ready for the PR. Drag them in yourself, or say which host to upload to.
```
