# Retro after a batch of threads

Read this when several threads have finished and the log probably missed friction. Ask each thread what slowed it down, combine the answers, and log what will recur.

1. **Ask each thread** (T3 Code: `t3_thread_send`; otherwise the user pastes it). Give each its own output file, in a scratch folder outside git:

   > Retro, no new work. Answer from this thread's own history, without rerunning anything or reading new files. Write up to 8 items to `<folder>/<slug>.md`, most costly first, one line each:
   > `[category] what happened (the command, file or tool, and how many times) → rough cost (tool calls, tokens or minutes) → fix → where it lands → size XS/S/M/L`
   > Categories: blocked-command, tool-limit, slow-step, stall, repo-gap, process.
   > List only what happened here, with no secrets. If nothing stands out, write "none". Then reply "done".

2. **Combine.** Read every answer and `hiccups.mjs list --all`. Merge duplicates across threads, drop what's already fixed, and check each top item against the current scripts, skills and code before you keep it. If the `context-audit` skill is installed, add its largest tool results and rereads.
3. **Log** each item that will recur: `hiccups.mjs again` for one that has an entry, a new entry otherwise, with one sighting per thread that hit it.
4. **Review** the log with the user as usual.
