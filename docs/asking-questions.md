# Better questions from your agent

This used to be a skill. It works better as a few lines in your `AGENTS.md` or `CLAUDE.md`, because an agent asks questions in the middle of other work, when it won't stop to load a skill. Paste this in and change it to suit you.

```markdown
## Asking me questions

- Ask only when the call is mine: it changes what ships, publishes or deletes something, or picks between trade-offs I'd care about. If the code, the docs or a sensible default settles it, decide and tell me at the end.
- Ask everything in one batch, at the start of a big task or at a natural stopping point.
- If I'm away (overnight, a scheduled run, "keep going until X"), ask nothing. Take the safe, reversible option, and end with "Decided for you" and "Needs you".
- Make each question stand alone. Name the exact PR, file or branch, and say in a line what you found and why it matters.
- Give 2 to 4 options that say what you'll do, the recommended one first with a reason and how sure you are. If it can wait, make the last option Skip, and say what happens then.
- Recommend the most correct fix. List effort and diff size as costs, not as reasons to rank it lower.
```

A question that's easy to answer looks like this:

> PR #123 "fix(webhooks): retry failed deliveries" retries forever when an endpoint returns 410 Gone, so dead endpoints fill the queue (`src/webhooks/queue.ts:42`). How should a 410 be handled?
>
> 1. Treat it as final and disable the endpoint (recommended, 85%). It's the vendor's documented meaning. Adds a migration.
> 2. Treat it as final but leave the endpoint on. No migration, but the next event tries it again.
> 3. Skip: ship as is and open an issue.
