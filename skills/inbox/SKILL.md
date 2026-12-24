---
name: inbox
description: Say what's waiting on the user across every open thread, PR and repo, ranked so what blocks other people comes first. Read-only. Use it for /inbox, "morning check", "catch me up", "what did I miss", "I'm back, where is everything", "which PRs need me", or "what needs me" asked about everything rather than one task. Not for what's left in the current thread (use settle).
---

# Inbox

Answer one question: across everything, what is waiting on the user, and in what order should they do it? They should be able to act from the first line without opening anything else.

Only look. Don't fetch, push, settle, comment, rerun CI or mark anything read.

## 1. Gather the GitHub and git facts

```sh
node <this skill's folder>/scripts/inbox-facts.mjs [repo paths…] [--no-gh]
```

It covers the user's open PRs, PRs that request their review, and each repo's worktrees, branches and stashes. Repos come from the arguments, then `repos` in `~/.agents/inbox.json` (see `references/inbox.example.json`), then the current repo.

- Exit 1 means something needs the user. An `UNKNOWN` line or exit 2 means a fact couldn't be read, so say that and don't call it clean.
- A waiting line that says `no review required` has nothing on GitHub blocking it. If the user merges their own PRs, list it as ready to land.
- If one check fails on every PR for reasons outside them (a preview deploy, a coverage bot), suggest adding it to `ignoreChecks` in that file, since it hides the real failures.

The script sees status, not meaning. Before you call a PR ready or waiting, read its comments and skim its diff: a green PR can still have a button with no route behind it, and then it needs the user. Two open PRs that touch the same files may conflict, and `git merge-tree` shows that without changing anything. Read the project's to-do file and open issues too, for dates and for problems users are hitting now.

## 2. Read the threads (T3 Code)

Without thread tools, skip this. The worktrees stand in for threads.

1. `t3_thread_list` with `allProjects: true`, `settled: false` and `includeSubagents: false`, paging with `cursor`. Leave out snoozed threads and this one.
2. Threads that are running, queued or waiting on another thread or a background task go under Waiting without a read. A row with `waitingForInput: true` needs the user, whatever its status.
3. Read the last reply of each other thread (`t3_thread_read`, `limit: 2`, `maxCharsPerItem: 3000`). It needs the user if it asks something, lists items for them, or failed partway. It's Quiet if it says the work is done and its PRs are merged. With more than about 30 threads, read those updated since the user left (or in the last 24 hours) and count the rest as "not read", never as Quiet.
4. Match each thread's `pullRequests` to the script's PR lines, so a PR shows once, under its thread.

## 3. Rank and report

Needs you goes in this order, oldest first within each. Something due within about two weeks goes above all of it, with its date.

1. someone else waits on the user: a review request, a reviewer's comment, changes requested
2. a thread idle on their answer
3. their work can't land: red checks, conflicts
4. ready to land: approved and green
5. work only on this disk: uncommitted files, commits no remote has, stashes
6. drafts, one line per repo with the search link

Start each line with Decide, Review or Do. Name the exact thing and link it (the PR URL, or the thread's `link`). Collapse more than five similar lines into a count with a link, and keep the whole report to one screen.

```
Inbox: 5 need you, 3 waiting, 14 quiet.

Needs you
1. Review: acme/web#88 "feat: dark mode" by bob, updated 2d ago. https://github.com/acme/web/pull/88
2. Do: reply to 2 threads from carol on acme/api#131 "fix(webhooks): retry failed deliveries". https://github.com/acme/api/pull/131
3. Decide: thread "Billing export" asks CSV or Parquet; it recommends CSV.
4. Do: fix `test (node 22)` failing on acme/api#127 "refactor(db): pool config". https://github.com/acme/api/pull/127
5. Do: ~/src/acme-api/.worktrees/spike-cache has 4 uncommitted files and 3 commits no remote has.

Waiting
- acme/api#129, #130: review required, checks green. https://github.com/acme/api/pulls?q=is%3Apr+is%3Aopen+author%3A%40me
- Thread "Nightly deps bump": running.

Quiet
- 14 threads with nothing open (PRs merged, worktrees clean). Settle them from the thread list.
```

Stop there. If the user wants to answer the Decide items now, ask them all in one batch, recommendation first.
