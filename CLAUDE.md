# CLAUDE.md

Spotter full-stack assessment: a React + Django app that recommends the safest truck route by
weather, load weight and travel time. The spec is Spotter's assessment PDF (kept outside the repo);
the task file in `.plans/` restates what to build.

These rules add to the global ones. Where they conflict, this file wins.

## Branches, PRs and merges

- `release` is the default and only long-lived branch. Never commit to it directly.
- Each phase of the task file gets its own branch, `phase-<n>-<kebab-name>`, cut from the latest
  `release`. The whole phase runs there: its work, fixes and re-tests.
- When the phase is done and its checks pass, push the branch and open a PR into `release`.
- Run the `code-review:code-review` plugin on that PR. Fix everything it flags on the same branch,
  re-run the phase's checks and push.
- Then squash-merge the PR into `release` and delete the branch. The next phase starts from the
  updated `release`.
- Committing, pushing, opening PRs and merging them as part of this flow is pre-approved; don't ask
  each time.
