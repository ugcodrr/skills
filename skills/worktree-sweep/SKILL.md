---
name: worktree-sweep
description: List the git worktrees, local branches and leftover refs whose work is merged or safe to drop, in groups with one delete command each. It deletes nothing until the user says yes to a group. Use it for "clean up worktrees", "clean up old branches", "which branches can I delete", "sweep the repo", "tidy up after the merges", "get some storage back", or after a merge train. Not for whether one thread can close (use settle) or planning merges (use merge-train).
---

# Worktree sweep

Answer which worktrees, branches and leftover refs can go, with one command per group, so the user can say yes to a group and be done. Look first, and delete only the groups they approve: a yes to one isn't a yes to another. In an unattended run delete nothing, and list each group and its command under "Needs you".

## 1. Run the script

```sh
node <this skill's folder>/scripts/sweep.mjs
```

It works from any checkout of the repo and deletes nothing. Each group shows its delete command and a row per item with the reason, except "Other refs", which other tools own and which get only a count. A group of branches or refs shows its first 10 rows, but its command takes the whole group, so give the full count when you ask. `--list <group>` prints every name the command takes, and `--all` prints every row, which gets very long in a big repo. The script exits 1 when something can go, 0 when nothing can, 2 when it couldn't check.

Notes under the header say what could be wrong with the picture, such as a remote it couldn't reach. Do what they suggest (usually `git fetch --all`) and rerun before you trust the groups. If a problem remains, say so in the report.

The rows explain themselves, apart from these:

- `branches/merged` uses `branch -D` because git can't see a squash or rebase merge. The script has already checked that the work is in the default branch.
- `worktrees/unmerged` and `branches/pushed` lose no commits, but the work may be unfinished.
- "Only copy" on a ref means deleting it loses that commit for good, so no command takes it.
- "Held back" items are locked, recently touched, checked out somewhere or kept by the settings. A branch joins its group once its worktree is gone.
- "Recently touched" only hints that someone may be in there, and running git in a worktree sets it off too. If the work is merged, the tree is clean and step 2 finds nobody using it, offer it with the merged group.

Settings are optional, in `.agents/worktree-sweep.json` (see `references/worktree-sweep.json`): `recentDays`, `keep` (regexes on paths and branches never to take), `buildOutput` (ignored paths that aren't work) and `tempRefs` (more ref prefixes that only hold leftovers).

## 2. Check who's using each worktree

The script can't see whether another agent is working in a worktree. In T3 Code, list the unsettled threads (`t3_thread_list`) and their worktrees (`t3_worktree_list` with each `threadId` and `limit: 1`: the ref marked `current` is that thread's, and the others belong to the whole repo), and hold back any that's in use. Elsewhere, treat worktrees in a host's own folder (`.claude/worktrees/`, `~/.codex/worktrees/`) as possibly in use unless they're merged or the user says the session is done.

## 3. Report, then ask once

```
Sweep of ~/code/api: 9 can go, 3 held back, 2 need you.

- worktrees/merged: 2 (fix-login: PR #41 merged; docs-typo: squash-merged). 1 held back, touched today
- branches/merged: 5, plus 2 more once their worktrees go
- refs/pr: 2 PR heads from merge-train, both still on GitHub
Needs you:
- worktrees/dirty: ../api-spike has 3 changed files
- branches/unpushed: experiment has 4 commits no remote has. Push it or keep it
```

Ask which groups to delete in one question (AskUserQuestion with multiSelect in Claude Code, otherwise one message with numbered options). Recommend the merged groups and `refs/pr`. Offer `worktrees/unmerged` and `branches/pushed` only as "if that work is abandoned". Never offer a group whose command is `none`. Ask nothing else: work that stays needs no decision, and a backup push is only worth raising if they ask.

## 4. Delete what they approved

Run each approved command exactly as printed, worktrees first, then branches, then refs, so the branches the worktrees free up are included. If a command guard blocks deletes for agents, give the user the commands instead.

`git worktree remove` refuses a worktree with changes. Leave that refusal alone. It also refuses one with submodules, where `--force` is fine if the sweep just showed that worktree clean.

Rerun the sweep and report the new counts.
