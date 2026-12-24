# Settings for the self-review skill

Optional, in `.agents/self-review.json` in the project, over `~/.agents/self-review.json` for rules you want everywhere (project keys win). [self-review.example.json](self-review.example.json) shows every key:

- `verify`: the command that has to pass.
- `protected`: path globs, gitignore-style, each with an optional `reason`. Touching one is an ERROR.
- `licenseHeader`: a `pattern` (regex) that new files matching `files` (globs) must carry near the top.
- `deny`: regexes that must not appear on added lines, each with an optional `message` that says the fix.
- `americanSpelling`: flag British spellings on added lines and in commit messages.
- `commentBlockLines`: the longest comment block allowed before a WARN (default 2).
- `commentDensity`: comment lines per 1,000 non-blank lines over all the code files the branch adds, as `warn` and `error` limits, once those files reach `minLines` (default 300). Count the project's own files to pick the limits.
- `endOfLineComments`: `false` makes a comment after code on the same line an ERROR. Lint directives (`# noqa`, `//nolint`) are skipped.

Without a file, the `protected`, `licenseHeader`, `deny`, `americanSpelling`, `commentDensity` and `endOfLineComments` checks are off and the rest still runs. Commit the file if the team shares the rules.
