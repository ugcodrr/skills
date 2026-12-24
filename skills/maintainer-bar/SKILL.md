---
name: maintainer-bar
description: Bring your own open PRs up to the bar a named maintainer reviews at. Sweep mode cleans up a batch and reports back; focus mode walks you through PRs or a local stack with a decision on each. Use it for "get my PRs ready for <maintainer>", "clean up my open PRs", "make it less sloppy", "ready for final review", "focus session", "walk me through these PRs", "go through the stack". Not for review comments (use review-replies) or the branch you're on (use self-review).
---

# Maintainer bar

Get the user's open PRs to the point where the maintainer reads them without finding sloppy code. You're the lead: a reviewer takes each PR in its own worktree and commits fixes, you check those commits, and the user OKs what gets pushed.

Pick the mode from how they ask:

- **Sweep** (the default): review a batch, then report. Works unattended.
- **Focus**: the user is here and wants a call on each PR. Follow `references/focus.md`, which adds a correctness review and one question per PR.

## Limits

- Reviewers fix structure and appearance only, on the user's own open PRs. Report anything that changes what a PR does, a PR that should be split, or one the maintainer may not want.
- Every push and description edit needs the user's OK, unless they authorized pushes for this run. One OK can cover a batch if you named each target.
- Never close, open, merge, comment on or review a PR, and never amend, rebase or force-push a pushed branch. Requested changes from a reviewer belong to `review-replies`, so list those under Needs you.
- Leave reviewers' worktrees for the user to remove, and list their paths.

## Setup, once per project

The bar is `.agents/maintainer-bar.md`. If it doesn't exist, write it as `references/bar-template.md` describes and show the user the draft before the first sweep, since they know the maintainer. After that, work from the file rather than working it out again from GitHub. In someone else's repo, add the file to `.git/info/exclude`.

The scripts keep a ledger, drafts, reports and saved descriptions in `.agents/maintainer-bar/` in the main checkout (`<state>` below, always an absolute path), out of git. The ledger has one row per PR: the head reviewed, the verdict, the date and the user's calls on it, which override the bar.

## Sweep

All scripts are in `<this skill's folder>/scripts/`.

1. **Triage** from an up-to-date default branch: `ledger.mjs archive`, then `triage.mjs [<n>...]`. It prints each PR's scope:
   - `full`: review the whole PR
   - `delta`: review only the new commits, and any merge it says was resolved by hand
   - `recheck`: read the new comments or base commits yourself, and start a reviewer only if they change what the PR does
   - `skip`: nothing new
2. **Plan.** Show each PR, its scope and the batches (up to 4 at a time, newest first; a stacked PR waits for its parent). Ask once for anything that's the user's call, including whether pushes are pre-authorized. In an unattended run, go ahead and hold every push and description edit.
3. **Review.** `brief.mjs <n>... [--fresh]` writes each reviewer's task to `<state>/briefs/<n>.md`. Give each to a fresh agent in its own worktree: T3 Code's `delegate_task` or Claude Code's Agent, both with `isolation: "worktree"`. With neither, review them yourself in `git worktree add --detach <path> <head sha>`.
4. **Check the commits**: `git log --oneline <head sha>..<sha>` and `git diff <head sha> <sha>`, where `<head sha>` is the one in the brief. Each one has to meet the bar and stay inside the limits. Search for callers of anything removed as unused. If a commit oversteps, start a fresh reviewer from the PR's head with the original brief, the findings and your objection. After two rounds on one PR, put it under Needs you.
5. **Apply.** Read the draft description against the diff, then dry-run:

   ```sh
   node <this skill's folder>/scripts/pr-apply.mjs <n> --sha <sha> --draft <state>/drafts/<n>.md --verdict "<ready as is | cleaned up | needs you>" --note "<the user's calls and open items>"
   ```

   It shows the commits and the description diff. Exit 1 means it refuses: the PR isn't the user's, or the commit doesn't fast-forward the branch. When there's nothing to push, `--sha` is the head sha from the brief, so a commit pushed during the review can't pass as reviewed. Leave out `--draft` when there's nothing to rewrite, and add `--from <worktree>` when this checkout doesn't have the commit. Once the user has OK'd it, rerun with `--apply`.

   A PR that's ready as is still needs its ledger row, or the next triage reviews it again. That run (`--sha <head sha>`, `--verdict` and `--apply` alone) needs no OK.
6. **Stacks.** When another PR is stacked on this one, carry the change up before reviewing it: the `merge-train` skill if it's installed, otherwise merge each branch into the one above, stop at a conflict, and verify the top. Those pushes need an OK too.

Run the project's verify before every push. The reviewer's run counts if it was at the commit you're pushing. Read the PR's checks once afterwards, and don't poll them.

## Report

After each batch:

```
Maintainer bar: 3 PRs, 1 cleaned up, 1 ready as is, 1 needs you.

- #412 fix(auth): refresh tokens before expiry. Cleaned up: cut 3 narrating comments, renamed check() to isExpired(). Pushed 1a2b3c4d, description rewritten.
- #415 feat(search): cursor pagination. Ready as is.
- #420 feat(api): bulk invites. Needs you.

Needs you
- #420 src/invites.ts:40: drops the `inviteCount` field outright, where the bar says breaking changes go behind a deprecation (#377). Recommend keeping the field for one release with a `Deprecation` header (needs OK: changes the response).

Reports: .agents/maintainer-bar/reports/412.md, 420.md
```

Ask the Needs you decisions in one batch, recommendation first (AskUserQuestion in Claude Code, otherwise one message with numbered options). In an unattended run leave them in the report, with each held `pr-apply.mjs ... --apply` command.
