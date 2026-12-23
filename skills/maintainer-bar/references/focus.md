# Focus mode

The user leaves with a decision on every PR in the set, each backed by a cleanup review and a correctness review they didn't have to read in full. If they aren't there, do the reviews, record them, and leave the questions for their return.

## Set up

- **The set.** The PRs, branches or stack the user names. Otherwise group their open PRs into standalone ones and stacks, and offer the groups in one question, with each PR's scope from `triage.mjs`.
- **Local branches** with no PR yet: read `local-stack.md` before the first review and again before the first fold.
- **Record.** Keep `<state>/focus/<date>-<name>/progress.md`: each PR's parent and head SHAs, whether it's pushed, each decision and its reason. You resume from it if the context fills up.
- **Order.** Up to 4 independent PRs at a time. In a local stack, go one PR at a time from the base up and fold approved fixes before reviewing the next, so each is reviewed against its real parent. For a pushed stack, review every PR first, then apply the approved fixes from the base up and merge up once.

## Review

Give each PR two fresh reviewers in parallel, each in its own worktree at the same head SHA:

- **Cleanup**: the brief from `brief.mjs`, as in a sweep.
- **Correctness**, read-only: `correctness-prompt.md`, filled in. A `skip` PR the user wants looked at again gets this on the whole PR, without the earlier findings.

Save reading, not depth:

- Under about 30 changed lines, one reviewer does both, as `correctness-prompt.md` says.
- One reviewer per role can take a whole stack from the base up, to about 1,500 hand-written lines. The base sets the style the PRs above copy, so do its style pass first. Split a PR over about 3,000 lines by folder.
- Skim lockfiles and generated files: check only that the PR's sources explain them.

## Check, then walk through it

Read every cleanup commit, settle disagreements against the code, and recheck findings on the final commit, since a cleanup can add a bug too. Recommend holding a PR with an open correctness concern. A fix that belongs to another PR goes in that PR.

Then give the user at most about 8 lines per PR: what it changes for users, a few quoted diff lines, the cleanup, confirmed bugs (and which were already on the base), and review feedback that still applies.

## Ask

One question per PR, up to 4 per call. Name the PR and its findings, then give 2 to 4 options:

- your recommendation first, marked "(Recommended)", with a one-line reason and a confidence. Recommend the most correct fix even when it's the bigger change, and say which PR should own it
- the others: keep as is, push or fold named fixes, a specific change
- "Hold" last, saying what stays pending

Name every push and description edit you're asking for. If a choice changes what users see, show before and after first.

## Act

- **Open PRs**: `pr-apply.mjs`, as in a sweep. Every PR gets a verdict in the ledger: "cleaned up" for a push, "ready as is" for a keep, "needs you" for a hold, with the reason in the note.
- **Pushed stacks** merge up, which pushes the branches above too, so get an OK for each of them.
- **Local stacks** fold as `local-stack.md` says. An OK to fold isn't an OK to push.
- After any restack, review each affected branch against its new parent (the `self-review` skill if it's installed, otherwise the project's verify).

## Report

```
Focus session: 4 PRs, 4 decided.

- #412 fix(auth): refresh tokens before expiry. Pushed 2 cleanup commits (9c1d2e3f), description rewritten.
- #415 feat(search): cursor pagination. Kept as is; you'll mark it ready.
- #418 refactor(db): move pool setup into the client. Held: pool.end() never runs on SIGTERM (src/db.ts:88), already on the base; fixing it in #421.
- feat/billing (1/2) add the invoice model. Folded 1 fixup and restacked feat/billing-ui on it. Not pushed.

Recorded in .agents/maintainer-bar/ledger.md and focus/2026-11-22-billing/progress.md.
Backup refs: refs/backup/20261122T1405/*. Reviewer worktrees are listed in progress.md.
```
