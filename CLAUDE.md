# RoleSift Rolecheck — Claude Instructions

## Commit discipline (critical)

At the end of every session, commit ALL changes before stopping — even unfinished work should go in as a WIP commit. Never leave uncommitted changes in a worktree. A clean `git status` is the only safe state to end on.

- Run `git status` before finishing any task. If anything is staged or unstaged, commit it.
- Use `git stash` only as a last resort. Commits are permanent; stashes get lost.
- Always push to `origin/main` after committing so changes are in the remote.
- After committing in a worktree, copy changed files to the main repo (`/Users/tescocharlie/Downloads/rolesift/rolecheck/site/`) so they stay in sync.

## Repo layout

- Main repo: `/Users/tescocharlie/Downloads/rolesift/rolecheck/`
- Worktrees live under `.claude/worktrees/` — treat them as temporary, always commit out of them.
- The production site files are in `site/`. The main JS bundle is `site/app.js`.

## Key files

- `site/app.js` — single JS bundle for all pages
- `site/site.css` — global stylesheet
- `site/plans.html` — dashboard Plans page (requires auth, has sidebar)
- `site/dev-plans.html` — dev preview of Plans page (mock auth, Pro plan)

## Dashboard shell pages

Pages that get the sidebar are controlled by `isDashboardShellPage()` in `app.js`. If a new dashboard page is added, add its filename to that allowlist.
