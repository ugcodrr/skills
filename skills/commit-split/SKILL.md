---
name: commit-split
description: Split a messy working tree into separate commits, one per unrelated change, in the project's commit style. It shows the plan and commits right away, stopping only for a possible secret or a change it can't place, and it never pushes. Use it for "split this into commits", "commit these separately", "untangle my changes", "this diff mixes two things", "make clean commits". Not for rewriting commits already made or writing the PR description (use pr-describe).
---

# Commit split

Turn the working tree's changes into a series of commits that each hold one change, with messages in the project's style. Show the plan, then commit: local commits are easy to undo, so they don't need an OK. Don't push.

The files on disk hold every change not yet committed, so leave them alone the whole time. Don't stash, reset hard, or check out or restore files, and let commit hooks run.

## 1. Read the rules

Take the commit style from the project's AGENTS.md, CLAUDE.md, CONTRIBUTING.md or commitlint config, else from `git log --oneline -20`, else use Conventional Commits. If you're on the default branch and the project branches before committing (public repos usually do), start a short `feat/`, `fix/` or `chore/` branch.

## 2. List the changes

From the repo root:

```sh
node <this skill's folder>/scripts/hunks.mjs [-- <path>...]
```

Each run of changed lines is its own hunk with an id that survives other commits. New, deleted and binary files are one item each, and a rename shows as a deletion and a new file. Hunks carry no context, so read `git diff -- <file>` where you need it. Exit 1 means there are changes, 0 a clean tree, 2 that it couldn't read them.

If something is already staged, the user probably meant it as a commit. Make it the first one, unless it plainly mixes changes too.

## 3. Plan

- One commit per change someone would review or revert on its own: a fix, a feature, a refactor, a formatting pass, a docs edit. Two edits in one file are often two changes.
- A deletion nothing else explains gets its own commit, even in a file another commit touches. Name it in the report with its `git revert` command, so a mistake costs one line to undo.
- Compare with the default branch (`git diff <default> -- <file>`). A line that's already there comes in with the next merge, so point it out.
- Keep together what has to land together: a function and its callers, code and its test, a schema and its migration, a manifest and its lockfile.
- Order them so each one builds where that's practical, with anything that looks tentative last.
- Leave out what looks accidental, such as a debug print or a stray file, and say so.

```
Plan: 3 commits on a new branch fix/retry-cancel (from main)

1. fix(api): stop retrying after the request is canceled
   4610617 5af1865  src/retry.ts
   e4f5a6b          test/retry.test.ts
2. refactor(api): read retry delays from config
   db704a0          src/retry.ts
   config/retry.json (new file)
3. docs: describe the retry settings
   0c1d2e3          README.md

Left out: 9a91ca0 src/retry.ts:31, a console.log that looks like debugging.
```

Show it and go on. Stop and ask first only when:

- something looks like a secret (`.env`, a key, a token)
- you can't tell which commit a hunk belongs to, and guessing wrong would mislead a reviewer
- the user asked to see the plan first

In an unattended run, leave those items uncommitted and list them under "Needs you".

## 4. Commit

Chain the whole plan in one command:

```sh
node <this skill's folder>/scripts/hunks.mjs stage <id|path>... && git commit -m "<summary>" &&
node <this skill's folder>/scripts/hunks.mjs stage <id|path>... && git commit -m "<summary>"
```

Add a second `-m` only for a reason the summary can't carry. An id that no longer matches exits 2 and stops the chain, so list again and go on from there.

Then list once more and read `git log --stat` for the new commits. Each one should hold what the plan says, and only what you meant to leave should be left. If a hook failed, rewrote files or swept in other changes, stop and report.

Commit one at a time, listing after each, when the same hunk appears twice in a file (the second can get a new id) or a commit hook rewrites files.

## 5. Report

```
3 commits on fix/retry-cancel, not pushed:
- 7c41e2a fix(api): stop retrying after the request is canceled
- 0b9d3f8 refactor(api): read retry delays from config
- e52a1c4 docs: describe the retry settings

Still in the tree: 9a91ca0 src/retry.ts:31 (the console.log, left out on purpose).
```
