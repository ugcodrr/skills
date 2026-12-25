# skills

Agent skills I use every day, mostly with Claude Code and Codex in [T3 Code](https://t3.codes). Each one is a folder with a `SKILL.md`, short enough to read in a few minutes and change to fit how you work. None of them need T3 Code. Where a host has a better tool, the skill says so and gives the fallback.

## Install

In Claude Code, add the marketplace, then install the plugins you want:

```text
/plugin marketplace add ugcodrr/skills
/plugin install threads@ugcodrr-skills
/plugin install prs@ugcodrr-skills
/plugin install design@ugcodrr-skills
/plugin install skill-tools@ugcodrr-skills
```

For any other agent, [skills.sh](https://skills.sh) installs all of them or just the ones you pick, in Codex, Cursor, OpenCode and more:

```bash
npx skills add ugcodrr/skills
```

Or paste this into your agent:

```text
Install the skills from https://github.com/ugcodrr/skills.
```

Or copy a folder from `skills/` into `~/.claude/skills/`, or your agent's skills folder, and edit it.

The scripts need Node 20 or later and git. The ones that read pull requests also need the [GitHub CLI](https://cli.github.com) 2.50 or later, logged in. gridlines and pr-visuals need Playwright, and each says how to install it.

Then ask in plain words ("can I close this?") or name the skill: `/settle`, or `/threads:settle` if you installed the plugin.

## Skills

### threads

| Skill | Use it when |
| --- | --- |
| [settle](skills/settle/SKILL.md) | You want to know what's left before a thread can close: what you have to decide, review or do. It rechecks the "done" and "passing" claims and finishes the small items itself. |
| [handoff](skills/handoff/SKILL.md) | Another agent, or you later, needs to pick up a thread without reading the conversation. |
| [retro](skills/retro/SKILL.md) | You want a thread's corrections turned into instruction lines, so the same mistakes don't happen again. |
| [unattended](skills/unattended/SKILL.md) | A run will go overnight, on a schedule, in a loop or "until X" with nobody watching. |
| [inbox](skills/inbox/SKILL.md) | You're back after time away and want everything waiting on you across threads, PRs and repos, ranked. |
| [second-opinion](skills/second-opinion/SKILL.md) | You want a plan, diff or finding list checked by a fresh agent or another model that hasn't seen your conclusion. |
| [hiccups](skills/hiccups/SKILL.md) | Agents keep hitting the same blocked command, slow step or workaround, and you want it logged, ranked and fixed. |
| [context-audit](skills/context-audit/SKILL.md) | Sessions fill up fast and you want to know which tools, reads and polling loops fill the context. |
| [split-threads](skills/split-threads/SKILL.md) | A feature is big enough to split across parallel agents, each on its own branch, and land as one verified branch. |
| [worktree-sweep](skills/worktree-sweep/SKILL.md) | You want to clean up worktrees, branches and refs whose work is merged or safe to drop, one group at a time. |

### prs

| Skill | Use it when |
| --- | --- |
| [self-review](skills/self-review/SKILL.md) | You're about to hand back or push a branch and want verify, a diff checker and a read of the diff run until it's clean. |
| [maintainer-bar](skills/maintainer-bar/SKILL.md) | Your open PRs need to meet a named maintainer's bar before they get to them. Focus mode walks you through the PRs that need your call. |
| [review-replies](skills/review-replies/SKILL.md) | Reviewers commented on your PRs and you want fixes committed and replies drafted for you to post. It never posts. |
| [merge-train](skills/merge-train/SKILL.md) | You want to know what can merge and in what order, which PRs conflict, or to carry a fix up a stack and restack after a merge. |
| [diff-proof](skills/diff-proof/SKILL.md) | A refactor, cleanup or perf change needs proof of what it changes in the output, with numbers a PR can quote. |
| [perf-review](skills/perf-review/SKILL.md) | You want a performance review ranked by real wins in your production context, with PRs only for what you approve. |
| [pr-describe](skills/pr-describe/SKILL.md) | You need a PR description written from the diff, ready to paste. |
| [commit-split](skills/commit-split/SKILL.md) | Your working tree mixes unrelated changes and you want one clean commit per change. |

### design

| Skill | Use it when |
| --- | --- |
| [gridlines](skills/gridlines/SKILL.md) | A layout looks off at the edges and you want guide lines drawn, the misses found and the padding fixed. |
| [design-hillclimb](skills/design-hillclimb/SKILL.md) | A screen or rendered image needs a design pass: a quick one with before and after pictures, a set of mockups to choose from, or a full measured run with a blind judge. |
| [pr-visuals](skills/pr-visuals/SKILL.md) | A PR changes what users see in a web app and needs framed before/after screenshots. |

### skill-tools

| Skill | Use it when |
| --- | --- |
| [skill-lint](skills/skill-lint/SKILL.md) | You're about to publish or commit a skill and want it checked against the style guide. |
| [skill-from-thread](skills/skill-from-thread/SKILL.md) | A thread finally got something working and you want it saved as a skill. |

Deciding when an agent should ask you something works better as a few lines in your `AGENTS.md` than as a skill. [docs/asking-questions.md](docs/asking-questions.md) has them ready to paste.

## Settings

Skills that need your project's details, like a verify command, a maintainer's bar or the probes to compare, read them from `.agents/<skill>.md` or `.agents/<skill>.json` in the project. Some also read `~/.agents/`, for settings you want everywhere. Most ship an example in their `references/` folder and work without one where they can. Settings live outside the skill folder, so updating a plugin never overwrites them.

## How they're written

Every skill here follows [docs/STYLE.md](docs/STYLE.md). The short version:

- The description says what the skill does and the phrases that should trigger it.
- The body opens with its goal, gives the few rules that matter and why, and shows one example of the output.
- Anything deterministic goes in a script: plain Node, no dependencies. Long reference material goes in `references/`.
- Each skill is read-only or asks before it does anything you can't undo.
- New skills and rewrites get tested against the old version and against no skill at all.

## License

MIT
