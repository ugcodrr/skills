# Check my claims

Read this when the user asks "are you sure", "prove it", "did you really run the tests" or "is that actually fixed". Answer one question: which claims in this thread still hold right now, and what shows it? Report, and fix nothing until they ask.

## Collect the claims

Read the whole thread, including subagent reports you passed on and what you wrote for others (PR bodies, commit messages, report files). A claim says something is true of the code or the world:

- **results**: done, fixed, passing, verified, tested
- **absence**: no change, identical, nothing else uses it, no regressions, safe to delete
- **state**: committed, pushed, merged, up to date
- **numbers**: a timing, count, size or percentage

If the user asked about one claim, check that one. If the thread makes none, say so in one line and stop.

## Test each against the last change

Find what the claim covers (files, a branch, remote state) and when that last changed: later edits in the thread, `git status --short`, `git log -1 --format='%h %s' -- <paths>`, a rebase, a dependency bump. Evidence from before that change no longer counts.

Then rerun the cheap checks: under about a minute with no side effects, using the project's own commands. For anything slower, or anything that writes, posts or touches production, name the command that would settle it.

- A pass has to show work. Exit 0 with "0 tests" or "no files matched" proves nothing.
- An absence needs a comparison: a diff, a grep for callers, before and after output.
- A subagent's "tests pass" is unproven until you've seen the output.

## Report

Mark each claim:

- **False**: a check shows the opposite.
- **Stale**: it was shown once, what it covers changed after, and the recheck is too slow to run now.
- **Unproven**: nothing has shown it, or it needs something you can't do here (a device, a look by eye, production).
- **Proven**: a check you ran just now shows it.

The tally goes first, then the claims in that order, one line each: the quote, where it was made, the evidence.

```
6 claims checked: 1 false, 1 stale, 1 unproven, 3 proven.

False
- "pushed to origin" (the reply after the rebase): `git ls-remote --heads origin fix/retry` shows 8d1e0f2, local HEAD is 3f9c2e1. Two commits not pushed.

Stale
- "full suite passes" (PR #131's Testing line): passed at 8d1e0f2, then src/queue.ts changed in 3f9c2e1. `npm test` takes about 6 minutes, not rerun.

Unproven
- "the retry banner looks right on mobile" (the subagent's report): no screenshot or device check ever ran.

Proven
- "typecheck is clean": `npm run typecheck` exit 0, "Found 0 errors", at 3f9c2e1.
- "webhook tests pass": `npx vitest run src/webhooks` "12 passed" at 3f9c2e1.
- "nothing else calls parseRetry": `rg -n 'parseRetry\(' src` finds only src/queue.ts:18 and its test.
```

Name any PR body, commit message or report that repeats a false or stale claim, so the user knows what to correct. When they ask for fixes, fix the false ones first, then check again.
