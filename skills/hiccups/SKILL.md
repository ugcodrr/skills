---
name: hiccups
description: Keep a log of what keeps costing agents time or tokens (blocked commands, tool limits, slow steps, stalls, repo gaps), then fix the worst with the user's OK. Log one in a couple of tool calls whenever something just cost you a retry or a workaround, then carry on. Use it for /hiccups, a "hiccup audit" or "hiccups review", "what slows the agents down", "what keeps blocking us", "fix the annoyances". Not for measuring what fills the context (use context-audit).
---

# Hiccups

A hiccup is friction that will happen again: something that made you stop, retry, work around, wait or spend tokens for no gain. Log it in a couple of tool calls and carry on with your task. Fixes wait for a review, where the user picks which to build.

```sh
node <this skill's folder>/scripts/hiccups.mjs find <words>        # is it logged already?
node <this skill's folder>/scripts/hiccups.mjs again <id> <note>   # it is: count another sighting
node <this skill's folder>/scripts/hiccups.mjs next-id             # it isn't: the next id and file name
node <this skill's folder>/scripts/hiccups.mjs list [--all]        # open entries, ranked
```

Each entry is its own file, so threads never overwrite each other. They live in `.agents/hiccups/entries/` in the repo's main checkout, or in the folder `~/.agents/hiccups.json` names (see `references/hiccups.json`) for one log across projects. If the project tracks that folder in git, commit an entry by its path alone. Otherwise keep it out of git with a `.gitignore` of `*` inside `.agents/hiccups/`. If the host blocks a write outside your worktree, put the entry in your reply.

## Log one

Count a blocked command you worked around, a tool that failed or returned wrong or cut-off data, a step much slower than it should be, a workaround you had to figure out again, a stalled thread or job, a prompt or plan that assumed the wrong code, or a rule that forced a long detour. Your own typo, a network blip and a check doing its job don't count.

Run `find` first. If an entry covers it, `again <id> <thread>: <one line>` is all you need, and it reopens one whose fix didn't hold. If only a `history` line covers it, or nothing does, run `next-id` and write that file:

```markdown
---
id: H<n>
title: <what goes wrong, in a few words>
status: open
category: <blocked-command | tool-limit | slow-step | stall | repo-gap | process>
seen: 1
last_seen: <YYYY-MM-DD>
cost: <1-5>
fix_size: <XS | S | M | L>
---

**What happens:** <one or two sentences, with the exact command, file:line or message>

**Workaround today:** <what agents do instead, or "none">

**Fix idea:** <the change that would remove it, and where it lands>

**Sightings:**
- <YYYY-MM-DD>, <thread title or link>: <one line>
```

- `cost`: 1 is seconds, 2 one retry, 3 minutes or a few thousand tokens, 4 a stalled step or review round, 5 a failed run.
- `fix_size`: XS is a line of docs, S a small script change, M a new script or skill rework, L a change that needs other people.
- `status`: `open`, `mitigated` (a documented workaround is enough for now), `fixed` (with a `**Fixed:**` line naming the commit or PR) or `wont-fix` (with the user's reason).

Record what you saw and mark guesses. Leave out secrets and personal data. Don't change permissions, guards, agent instructions or skills while logging, since those are the fixes the user picks later.

If `list` prints `duplicate id`, two threads picked it at once: rename the later file and its `id:` to a fresh one.

## Review the log

When the user asks. After a big batch of threads, gather their answers first (`references/batch-retro.md`).

1. Run `list`. It ranks by `seen × cost ÷ fix size`, which is only where to start: recommend the fix that removes the cause, and show its size beside it.
2. Check that the top ones are still real, and close any that aren't.
3. Ask in one batch which to build (AskUserQuestion with multiSelect in Claude Code, otherwise one message with numbered options). Give each option its id and title, the fix and where it lands, its size and what it saves. In an unattended run build nothing, and list them under "Needs you".
4. Build only what they approved. For agent instructions, permissions and guards, make the exact change and nothing wider, since every thread is affected. A narrow rule or a script beats loosening a guard. Write up anything too big for this thread wherever the project keeps tasks.
5. Mark each entry's status. When closed entries pile up, offer to fold them into `history.md` beside the `entries` folder, one line each: `- H4 <what went wrong>: <the fix> (<commit>)`. `find` searches it too.

```
Hiccups review: 3 fixed, 1 won't fix, 4 still open.

Fixed
- H4 gh picks the upstream repo in forks: default repo set in scripts/setup.sh (a1b2c3d)
- H7 the full test suite runs for one-file changes: `npm test -- --changed` in CONTRIBUTING.md (e4f5a6b)
- H9 lint prints 4,000 lines: `--quiet` in the "lint" script (c7d8e9f)

Won't fix
- H2 sandbox blocks network in tests: tests stay offline.

Still open
- H11 preview server hangs on first start (M): not picked this round.
- H12, H14, H15: below the cut; rechecked, still real.
```
