---
name: unattended
description: Rules for a run nobody watches. It checks the brief before launch, then asks nothing, commits only to local branches, pushes, posts or deletes only what the brief authorized, and ends with "Decided for you" and "Needs you". Use it for "run this overnight", "going to bed, keep working", "before I sleep", "stop by 7am", "keep going until the tests pass", "work through the backlog", scheduled tasks, /loop, and writing such a run's prompt. Not for a morning summary of every thread (use inbox).
---

# Unattended

A run nobody watches has to finish on its own, leave nothing it can't undo, and hand back a report the user can act on in two minutes. Two rules come before the brief's task: ask nothing once the user has gone, and take no outward action (a push, a post, a delete, spending) that the brief didn't name exactly.

## 1. Check the brief before launch

While the user is still around, fix gaps with them in one batch of questions. Once they're gone, log each gap and take the safest reading.

- **The base.** Record the full SHA the run starts from, and check that the files and symbols the brief names exist there. Look again if the base has moved.
- **What it touches.** Exact paths and branches, plus any open PR, thread or run already working there. Skip an item someone else is doing.
- **What counts as done.** The verify command and what it must print ("exit 0 and `14 passed`"). "Keep going until X" needs X to be a command that can say yes, plus a cap on attempts.
- **What it may do outside this machine.** Each action with its target: "push `fix/retry-cap` to origin and open a draft PR". Anything unnamed isn't authorized.
- **When it stops.** A budget (a time, a usage reading or a count of items or attempts) with a soft limit that starts nothing new and a hard limit that ends the run. Check that the limits don't contradict each other. If a reading fails, treat it as the hard limit.

Defaults for every run can live in `.agents/unattended.md` in the project or `~/.agents/unattended.md` (see `references/unattended.example.md`). The brief wins where they differ.

## 2. During the run

- **Decide or skip, never wait.** When the code or docs don't answer a question, take the recommended option if it's safe and reversible (a local commit, a new branch, a new file), and log it under Decided for you. If it publishes, deletes, overwrites someone's work, spends money or goes beyond the brief, skip it and log it under Needs you.
- **Keep a log a fresh agent could resume from.** Write `.agents/unattended/<run>/log.md` in the main checkout, so it outlives the run's worktree (or `~/.agents/unattended/<run>/log.md` if the host blocks writes to the main checkout). Start it from `references/log-template.md`, and update it after each step with the next action. Keep the folder out of git with a `.gitignore` of `*` inside it.
- **Keep git local.** One branch per item, cut from the recorded base. Commit unfinished work as WIP rather than stashing it, since every worktree shares one stash list. When the brief authorized a push, push only the commit that passed every check, and never force.
- **Stay out of others' way.** If the run's own worktree has changes you didn't make, someone is working there, so stop. In a shared checkout, commit only your own paths.
- **Wait properly.** Run long jobs in the background and act on their completion. Give every probe a timeout, so one hang can't eat the run.
- **Drop what's stuck.** The same failure twice with the same approach ends that item. Log it and move on.
- **Read the budget** before each item and after each expensive step.

## 3. Stop and report

Stop when the goal check passes, the hard limit hits, a pre-launch check fails, or going on needs an action the brief didn't authorize. Commit what's done and finish the log.

Keep the report under about 25 lines. A known way the work can still break goes in it, not only in the log. Lead with what's done and where it lives, each item with its branch and SHA, PR or file. End with why it stopped, the log's path, and whether the thread is safe to close (the `settle` skill if it's installed).

```
Overnight run: 2 of 3 items done on local branches. Nothing pushed (the brief didn't authorize it).

Done
- `fix/retry-cap` 3f9c2e1a7b: retries stop after 5 attempts. `npx vitest run src/webhooks`: 14 passed.
- `test/backoff-helper` 8d1e0f2c44: tests for the backoff math. `npx vitest run src/queue`: 9 passed.

Decided for you
- Backoff cap of 30s, matching the HTTP client's timeout (src/http.ts:12). One constant to change.
- Reused the backoff helper in src/util/backoff.ts instead of adding a second one.

Needs you
- Decide: item 3 removes the public /v1/hooks route. Skipped, since it deletes an API. Recommended: deprecate it first.
- Do: push both branches and open PRs. Bodies are drafted in .agents/unattended/webhooks/drafts/.
- Review: `fix/retry-cap` conflicts with PR #131 "fix(webhooks): retry failed deliveries" in src/queue.ts (`git merge-tree`). Whichever lands second resolves it.

Stopped at the hard budget limit after item 2 (20 of 20 build attempts).
Log: ~/src/acme-api/.agents/unattended/webhooks/log.md
Not safe to close: 2 branches have unpushed commits.
```
