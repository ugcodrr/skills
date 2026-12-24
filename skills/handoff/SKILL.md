---
name: handoff
description: Write a cold-start note or a paste-ready prompt from the current thread, so another agent or the user next week can continue without reading the conversation. Use it for /handoff, "write a handoff", "hand this off", "get to a stopping point", "I'll pick this up later", "draft a prompt to continue tomorrow", "context is getting long". Not for whether the thread can close (use settle) or launching several threads to build one feature (use split-threads).
---

# Handoff

Let someone who can't see this conversation continue the work within five minutes. Write the note and change nothing else: no fetch, push, commit or stopping of jobs.

## 1. Pull it out of the conversation

Read the whole thread and any brief it named. Collect:

- the goal as the user would say it, with any later change to it
- decisions, each with its reason and who made it (the user, or you for them)
- what was ruled out, and the evidence that ruled it out, so nobody tries it again
- open questions
- the one action you'd take next

## 2. Check the live state

Earlier messages go stale, so read the state now. For each repo or worktree touched: its path, branch, HEAD's full SHA, uncommitted files, this thread's stashes, whether the remote has HEAD (`git ls-remote --heads <remote> <branch>`, not tracking refs), the PR and whether its head is your commit, and background jobs still running with where their output lands.

Say a check passes only if it ran after the last change. Rerun a cheap one. Otherwise write "last passed at `<sha>`" or "not run". If you couldn't read a fact, write that it's unknown.

## 3. Write the note

Follow the example's sections and leave out empty ones. Aim for under 40 lines.

- Uncommitted or unpushed work comes first under State, with the worktree that must not be removed.
- Every state line carries its evidence: a SHA, or a command and its result.
- Use absolute paths and full links, never "the file we discussed".
- The next step names one concrete action with its file or command.
- Link long material, skip the story of how you got here, and leave out secrets.

Then read it once as a stranger, and rewrite any line that only makes sense if you were there.

## 4. Put it where it survives

Use the place the user named. Otherwise write `.agents/handoff/<YYYY-MM-DD>-<slug>.md` in the main checkout (the first path `git worktree list` prints), since this worktree may be removed. Keep the folder out of git with a `.gitignore` of `*` inside it, unless the project tracks it. If the host blocks a write outside your worktree, put the whole note in the reply.

Then reply with the path and a short prompt in a code block, ready to paste into a new chat: the next step as an instruction, the file to read first, and anything that must not be lost. If the reader is on another machine, or there's no repo, the block holds the whole note instead, since a file git ignores won't reach them.

```markdown
# Handoff: retry failed webhook deliveries

**Goal:** failed webhook deliveries retry with backoff instead of being dropped (acme/api#123).

**State** (checked live)
- Uncommitted: src/webhooks/queue.ts, backoff cap half done. Keep the worktree.
- Branch `fix/webhook-retry` in ~/src/acme-api/.worktrees/webhook-retry, HEAD 3f9c2e1a7b04d5c6e8f9a0b1c2d3e4f5a6b7c8d9, 2 commits ahead of main, and origin has the same SHA.
- PR #131 "fix(webhooks): retry failed deliveries": draft, head 3f9c2e1, CI green.
- `npx vitest run src/webhooks`: 12 passed at 3f9c2e1. Typecheck not run since then.

**Decisions**
- Backoff lives in the queue, not the HTTP client: the client is shared with sync calls that must not wait (user's call).
- At most 5 attempts, per the vendor's retry docs (link below).

**Ruled out**
- The job library's built-in retry: it retries the whole batch, so one dead endpoint delays every delivery. Tried in 8d1e0f2, reverted in 3f9c2e1.

**Next step**
Finish `maxDelayMs` in src/webhooks/queue.ts:42, then run `npx vitest run src/webhooks` and `npm run typecheck`.

**Open questions**
- Should a delivery that runs out of retries alert someone? Asked, not answered. Recommended: log only for now.

**Where things live**
- Worktree: ~/src/acme-api/.worktrees/webhook-retry
- PR: https://github.com/acme/api/pull/131
- Vendor retry docs: https://docs.example.com/webhooks#retries
```
