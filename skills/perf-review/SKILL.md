---
name: perf-review
description: Code-reading performance review against an eleven-point checklist. It ranks findings by estimated win under the project's production load, checks them against earlier reports and open PRs, and builds PRs only for the ones the user picks. Use it for a "perf review", "speed this up", "optimize CPU and memory usage", "make it lighter to run", "low-hanging fruit", "why is X slow". Not for measuring a change you already made (use diff-proof) or finding bloat and dead code.
---

# Perf review

Find the performance wins worth a PR, show each one from the code, and rank them by what they'd save in production. You're the lead: reviewers read and return findings, you check every one yourself, and the user picks what gets built.

- Until the user picks, only read: no edits, benchmarks, services or external calls.
- A change to responses, stored data, ordering or dependencies needs the user's OK. Mark it "needs OK" rather than ranking it lower.
- Keep production details (hostnames, addresses, server paths) out of commits and PRs.

## 1. Set the scope

Read `references/checklist.md` for the eleven questions, the floors a finding must clear, and how to size one. Then read `.agents/perf-review.md`, the project's context file: load, hard limits, hot paths and what's already covered or dismissed (`references/perf-review.md` is a filled-in example). What counts as a win depends on it. If it doesn't exist, ask for those numbers once and offer to write the file. If nobody can answer, estimate from the code, mark each win "assumes <what>", and say so at the top of the report.

Split the review by the context file's areas, or by the top-level folders that hold hot paths. A narrow ask (one endpoint, one PR) is one area. Fetch first, review the tip of the default branch or the PR's head, and note the commit, since line numbers go stale.

## 2. Review

Give each area to a fresh reviewer with `references/reviewer-prompt.md` filled in, all at once (Agent calls in Claude Code, `delegate_task` in T3 Code). Without subagents, or for one small area, do it yourself.

## 3. Check every finding

- Open each cited line. Drop a finding if the code doesn't do what it says, the path is cold, or the win is under the floors. A wrong one sounds just as confident as a right one.
- Match it against the context file and the earlier reports in `.agents/perf-review/`.
- Look for work in flight:

  ```sh
  node <this skill's folder>/scripts/open-prs-touching.mjs <repo-relative path or folder>...
  ```

  Exit 1 means an open PR touches one of them, 2 that it couldn't check everything. The same lines with the same aim is a duplicate, and anything else is a conflict to note. Search closed PRs too (`gh pr list --state all --search "<keywords>"`), since they often say why an idea was turned down.

## 4. Report

Write `.agents/perf-review/<YYYY-MM-DD>.md`: the commit and scope, the findings ranked by the estimated win of the best fix, with the arithmetic for each, then known items and what was checked and clean. Later runs compare against it. Keep the folder out of git with a `.gitignore` of `*`, since it quotes production numbers.

In chat, give the top picks:

```
Perf review of acme/api at 1a2b3c4 (origin/main): 3 areas, 5 new findings, 2 known.
Report: .agents/perf-review/2026-01-15.md

| # | Finding | Where | Est. win | Effort | Output |
|---|---|---|---|---|---|
| 1 | Partner price calls run one cart item at a time | src/pricing/quote.ts:31 | est. 240 ms per 3-item quote, stays under 25/s | S | none |
| 2 | Export loads all of `orders` into memory | bin/export.ts:12 | est. 3 GB less peak memory | M | none |
| 3 | Order list sorted in full for the top 10 | src/routes/orders.ts:140 | est. 6 ms per page | S | needs OK (tie order) |

Known: P3 (export transaction). #2 touches bin/export.ts like open PR #140 (another concern).
```

Then ask which to build, in that order (AskUserQuestion with multiSelect in Claude Code, otherwise one message with numbered options). Recommend every fix that's correct and worth its win, whatever its size. In an unattended run, stop here with the picks under "Needs you".

## 5. Build the picks

1. One branch per finding, off the default branch, committed locally. Rerun the open-PR check right before you start.
2. Fix the cost at its source. Show that output is unchanged wherever the user didn't approve a change, and measure before and after (the `diff-proof` skill if it's installed).
3. Run the project's checks, and have a fresh reviewer read the diff. A pick whose checks still fail after three attempts goes under "Needs you".
4. Show the user each pick's diff size, measured win, review result and PR description draft. A number goes in the description only if it was measured.
5. After they sign off, push the branch without force and open the PR.

End with each pick's branch or PR, "Decided for you" and "Needs you".
