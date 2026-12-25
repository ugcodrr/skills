---
name: settle
description: Say whether the current thread can be closed without losing work, and what's left, split into what the user has to do, what the agent does and what's waiting on others. It finishes quick local checks itself, and can check every "done" claim against fresh evidence. Use it for /settle, "ok to settle?", "anything left", "are we done", "is everything committed and pushed", "wrap up", "are you sure", "prove it". Not for all threads at once (use inbox) or a note to continue elsewhere (use handoff).
---

# Settle

Closing a thread lets its worktree go, so anything that lives only in the thread or the worktree is lost. Answer two questions: is it safe to close, and what's still open? The user should be able to read the answer cold in under a minute.

If they're doubting a claim ("are you sure", "prove it"), follow `references/check-claims.md` instead.

## 1. Gather what's open

Check only what this thread touched, and check it live: another thread may have pushed or merged since your last report.

- **The task.** Reread the first message and any brief it named, item by item. A skipped or half-done item is open. If you can't find the brief, say so.
- **The conversation.** Later asks, questions either side never answered, things you said you'd do, choices you made that the user hasn't seen, "fixed" or "passing" claims with no check after the last change, and drafts the user still has to send.
- **Git and PRs.** From each repo or worktree touched, run this with every branch the thread committed to. It only reads.

  ```sh
  node <this skill's folder>/scripts/settle-facts.mjs <branch>... [--remote <name>] [--no-gh]
  ```

  An `UNKNOWN` line or exit code 2 means unchecked, not clean. Every worktree shares one stash list, so count only the stashes this thread made. A PR is this thread's only if its head is this thread's commit, or the script says it merged with that commit in it, since `gh` matches by branch name.
- **Running work.** Shell tasks, subagents, scheduled jobs, PR watches, dev servers, and another thread working in this same worktree. Read each status once.
- **Leftovers.** Worktrees, branches and temp files this thread made.

## 2. Finish the small things

Do quick local work now rather than listing it: rerun a check that takes under a minute, or answer a question you still owe. Don't commit, push, post, delete or clean up anything yet, and don't start a slow test run or build. Those wait for the user's word.

## 3. Sort what remains

Each item goes in one bucket, on one line that names the exact thing and its evidence:

- **You**: only the user can do it. Start with the verb: **Decide**, **Review** or **Do**. Something you can do yourself doesn't belong here.
- **Me**: you can finish it, but it needs a go: commits, cleanup, a slow check.
- **Waiting**: CI, a reviewer, another thread. Say who, and how the user will hear.

Work that will outlive the thread needs a record outside it: an issue, the project's to-do file, a PR description. Mark it "(only in this thread)" if it has none. A file in this worktree counts only once it's committed and pushed, so an ignored file doesn't. If another thread has taken an item, make sure it can reach the work without this worktree.

Leave out ideas nobody asked for, finished work and passing checks.

## 4. Report

The first line is the verdict. Closing isn't safe while there's uncommitted work, a commit no remote has (the script says when a squash merge took it in), this thread's stash, a job or another thread still using the worktree, an unread fact or an item only in this thread. The user can drop any of these, but don't assume they would.

- `Settled.` plus one line on where the work lives. Stop there.
- `Safe to close:` when what's left is recorded elsewhere or waiting on others.
- `Not yet:` plus what blocks it.

```
Not yet: README.md is uncommitted. 2 for you, 2 for me, 1 waiting.

You
- Decide: keep the old /v1 export route, or drop it in this PR? I'd drop it, nothing calls it (src/routes/export.ts:12)
- Do: paste the PR body above into #12 "feat(settle): add skill"

Me
- Commit and push README.md
- Remove worktree ../acme-web-fix-links (branch merged in #9)

Waiting
- CI on #12 "feat(settle): add skill", 2 of 5 checks still running. The PR page shows when they finish.
```

If the user is around, ask any decisions in one batch, recommendation first (AskUserQuestion in Claude Code, otherwise one message with numbered options). In an unattended run, leave them under You.

If Me isn't empty, end with "Say go and I'll do the Me list." On go (or `/settle go`), do it within the user's usual rules for commits, pushes and posts, then check again and give the new verdict.
