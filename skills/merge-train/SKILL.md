---
name: merge-train
description: Plan and carry out merging a GitHub repo's open PRs. It finds which are ready, which conflict and which are stacked, then does the git work that order needs. Use it for "what can merge", "which PRs are ready", "merge order", "is this safe to merge", "fix the merge conflicts", "carry this fix up the stack", "restack after the parent merged", "fold these fixups". Not for reviewing a PR's code (use self-review) or cleanup after merges (use worktree-sweep).
---

# Merge train

Answer what can merge now, in what order, and what has to change first. Then do the git work that order needs. Run only the section the request calls for.

- Don't merge, comment on, close or retarget a PR without the user's OK, and never push to someone else's.
- Carry fixes up a pushed stack with merge commits, not a rebase. The only force-push is a restack's `--force-with-lease`, and each PR needs its own OK for that.
- Ask for the pushes and the order in one batch, recommendation first (AskUserQuestion in Claude Code, otherwise one message with numbered options). In an unattended run push nothing, and list each push under "Needs you".

The scripts run from any checkout of the repo as `node <this skill's folder>/scripts/<name>.mjs`, and need `gh` logged in and git 2.38 or newer (2.45 for `fold-stack.mjs`). Settings are optional, in `.agents/merge-train.json` (see `references/merge-train.json`): `verify`, `author` (`@me` by default), `botAuthors` and `lockfiles` (it replaces the built-in list, so name every lockfile you use). `verify` runs in a fresh worktree, so it has to install dependencies too. Without it, take the command from the project's instructions.

## Plan

```sh
node <this skill's folder>/scripts/merge-train.mjs [--author <login>|any] [--bots]
```

It only reads, apart from fetching each PR's head as `refs/pr/<n>`. It prints a count per section and writes the detail to `.agents/merge-train/plan.md` in the main checkout. Read only the sections you need.

- `--only 12 15` answers for those PRs, two lines each, and writes no plan. Use it for "is this safe to merge".
- `--check` says whether an existing plan is still current. Exit 1 means stale, so rerun the plan.
- Plan while a parent PR is still open. The script remembers each child's parent for the restack.

Know what "ready" covers: not a draft, not stacked on an open PR or on a branch that already merged, merges cleanly into its base, no failing check. Conflicts are tested only among the PRs in the plan, which are yours by default, so rerun with `--author any` before you say nothing else open conflicts. It doesn't cover approval, so check `gh pr view <n> --json reviewDecision` when that matters. It doesn't cover sense either: skim each diff for a change nothing uses yet or a button with nothing behind it. For two PRs that merge cleanly but break together, write a line in `.agents/merge-train/notes.md`, which the plan quotes.

## Carry a fix up a stack

After pushing a change to a PR with others stacked on it:

```sh
node <this skill's folder>/scripts/stack-up.mjs <pr> [--push] [--verify '<command>' | --no-verify]
```

Without `--push` it's a dry run. Show that to the user. With `--push` it verifies every merged tip in a temporary worktree and pushes them all together only if every one passes. Use `--no-verify` only when these same merged trees just passed.

Exit 1 says why it stopped. On a conflict it prints the merge to do by hand in a checkout of that branch. Resolve it, verify, push under the same OK, then run stack-up on that PR to carry it higher. In a conflicted lockfile, don't take one side and reinstall, which re-resolves every dependency. npm, pnpm and yarn read the conflict markers, so resolve the manifests and rerun the install (`npm install --package-lock-only`, `pnpm install --lockfile-only`, `yarn install`).

## Restack after a parent squash-merges

Check that it's needed. If `git merge-tree --write-tree <base> <child>` is clean, retargeting the child and merging the base into it gives the right diff with an ordinary push. Restack when that conflicts, when the parent was force-pushed after the child branched (a merge brings back what it dropped), or when the project wants a linear history.

```sh
node <this skill's folder>/scripts/restack.mjs <child pr>
```

It runs nothing. It lists the commits the child keeps, any it leaves out because the parent dropped them, and the commands, ending in a push pinned to the child's current head. Get the OK, then run them in order. Stop before the push if the log shows a commit the script didn't list, or if verify fails. After the push, move the local branch with the `rebase --onto` it prints for that, or the next commit there can't be pushed.

Resolve a conflict file by file. Here "ours" is the branch you're moving onto. PRs stacked on the child need the same move afterwards, each with its own OK.

## Fold fixups into a local stack

For an unpushed stack whose branches are joined by merges, which `git rebase --autosquash` can't fold:

```sh
node <this skill's folder>/scripts/fold-stack.mjs --base <ref> <top branch> [--apply]
```

Run `git fetch` first, since it refuses to rewrite a commit a remote already has. The dry run shows where each `fixup! <subject>` commit lands. `--apply` backs up every branch under `refs/fold-backup/` and moves them together. Read `references/fold-stack.md` when it stops, and for rewording, dropping or mapping commits. A linear stack can use `git rebase --autosquash --update-refs`.

## Rare cases

`references/github-stacks.md` covers linking PRs with `gh stack`, folding one PR into its parent, and a base GitHub won't change.

After merges, the `worktree-sweep` skill lists the worktrees, branches and `refs/pr/*` refs that can go.

## Report

Lead with what can merge right now, then the stacks in order, then what needs a fix and from whom. Name the conflicting files.

```
Ready now, any order: #12 docs: fix typos, #15 test: cover ranges
Ready, in this order:
- #18 then #21: both edit src/router.ts, so #21 needs a fix once #18 merges
- stack #30 -> #31 -> #32: #30 is ready; restack #31 once it merges
Needs a fix:
- #25 conflicts with main in src/app.ts (14 commits behind): its author merges main in
Drafts: #33. Plan checked fresh at 14:02 UTC.
```

For a list to send a maintainer, use the format in `references/maintainer-list.md`.
