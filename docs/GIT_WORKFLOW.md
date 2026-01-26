# Git workflow and implementation dates

- Keep frontend and backend as independent repositories.
- Use `main` for reviewed work and a feature branch for each coherent change.
- Write meaningful Conventional Commits based on actual features, fixes, tests, refactoring, or documentation.
- Run production builds, type checks, and applicable integration tests before pushing. Record missing checks honestly.
- Open a PR against `main`; leave incomplete milestones as drafts. Merge after review and required checks.
- Preserve shared history. Do not reset, force push, fabricate activity, or discard completed code.

## Dates and planning

The requested historical planning window is January 18 through May 24, 2026, with five workdays per week and a proposed variation of 6–13 commits per workday. This describes a planning preference, not evidence of completed development.

Actual execution in this workspace began November 1, 2026. Commits use explicitly selected historical author and committer timestamps. These metadata dates are separate from actual execution dates, recorded in EXECUTION_LOG.md. Published dates must not be rewritten without explicit approval. Commit counts follow meaningful changes rather than a daily quota.

## Initial audit — November 1, 2026

The local repository had zero commits on an unborn `master` branch. The configured GitHub remote had zero commits and no branch refs. The backend had 27 untracked files; the frontend had 16. There was no existing shared history to rewrite.

The first `main` commit records project documentation. Implementation and validation changes are committed on feature branches and submitted through PRs.
